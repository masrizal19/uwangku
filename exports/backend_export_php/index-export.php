<?php
declare(strict_types=1);

/**
 * Halaman Penuh Standalone Export UWANG (TANPA iframe)
 * URL: https://api-uwangku.mkverse.my.id/api/export/index-export.php
 * Query: ?project_id=<ID>&kind=<mutasi|upah|barang>&period=<all|month|range>&from=<YYYY-MM-DD>&to=<YYYY-MM-DD>&mode=<rekap|bukti>&wk=<worker_id|all>
 *
 * Keamanan & Akurasi:
 * - Autentikasi wajib lewat auth_guard.php (Bearer token atau session cookie terikat akun)
 * - 403 Forbidden jika project_id bukan milik akun yang login
 * - Semua query terfilter ketat oleh user_id & project_id dengan PDO Prepared Statements
 * - Anti-double counting: 5 kartu ringkasan murni dari uwang_transactions
 * - Kategori case-insensitive & trimmed
 * - LEFT JOIN uwang_workers untuk riwayat upah
 * - Tanpa kolom owner_name di uwang_projects
 */

require_once __DIR__ . '/auth_guard.php';
export_apply_cors(false);

$pdo = export_get_pdo();
$user = export_require_user($pdo, false);
$uid = (string)$user['id'];
$params = export_normalize_params();
$ownedProjects = export_list_owned_projects($pdo, $uid);
$project = export_assert_project_owner($pdo, $params['project_id'], $uid, false);
$pid = (string)$project['id'];

[$start, $end, $periodLabel] = export_resolve_date_bounds($params['period'], $params['from'], $params['to']);

// Pengaturan cetak per akun + proyek
$pref = ['scale' => 100, 'paper' => 'A4', 'orientation' => 'portrait'];
try {
    export_ensure_settings_table($pdo);
    $st = $pdo->prepare(
        'SELECT scale, paper, orientation FROM uwang_export_settings WHERE user_id = :uid AND project_id = :pid LIMIT 1'
    );
    $st->execute([':uid' => $uid, ':pid' => $pid]);
    if ($r = $st->fetch(PDO::FETCH_ASSOC)) {
        $pref['scale'] = max(60, min(130, (int)$r['scale']));
        $pref['paper'] = in_array($r['paper'], ['A4', 'F4', 'Letter'], true) ? $r['paper'] : 'A4';
        $pref['orientation'] = $r['orientation'] === 'landscape' ? 'landscape' : 'portrait';
    }
} catch (Throwable) {
    // Tetap jalan dengan nilai default jika tabel belum dibuat
}

// Ambil transaksi proyek (sumber utama 5 kartu ringkasan - anti-double counting)
$txSql = 'SELECT id, `date`, `time`, `type`, `category`, `note`, `party`, `method`, `amount`, `status`, `receipt_url`
          FROM uwang_transactions
          WHERE project_id = :pid AND user_id = :uid';
$txBind = [':pid' => $pid, ':uid' => $uid];
if ($start !== null) {
    $txSql .= ' AND `date` >= :start';
    $txBind[':start'] = $start;
}
if ($end !== null) {
    $txSql .= ' AND `date` <= :end';
    $txBind[':end'] = $end;
}
$txSql .= ' ORDER BY `display_order` DESC, `date` DESC, `time` DESC';
$txStmt = $pdo->prepare($txSql);
$txStmt->execute($txBind);
$transactions = $txStmt->fetchAll(PDO::FETCH_ASSOC) ?: [];

$sumIncome = 0.0;
$sumExpense = 0.0;
$sumWage = 0.0;
$sumMaterial = 0.0;
foreach ($transactions as $t) {
    $amt = (float)$t['amount'];
    $type = strtolower(trim((string)$t['type']));
    if ($type === 'income') {
        $sumIncome += $amt;
    } else {
        $sumExpense += $amt;
        $canon = export_canonical_category((string)($t['category'] ?? ''), $type);
        if ($canon === 'wage') {
            $sumWage += $amt;
        } elseif ($canon === 'material') {
            $sumMaterial += $amt;
        }
    }
}
$sumBalance = $sumIncome - $sumExpense;
$walletSummary = export_compute_wallet_summary($pdo, $uid, $pid, false);

// Data tukang & pembayaran upah
$workersStmt = $pdo->prepare(
    'SELECT id, name, role, phone, wage, is_active
     FROM uwang_workers
     WHERE project_id = :pid AND user_id = :uid
     ORDER BY name ASC'
);
$workersStmt->execute([':pid' => $pid, ':uid' => $uid]);
$workers = $workersStmt->fetchAll(PDO::FETCH_ASSOC) ?: [];

$pays = [];
if ($params['kind'] === 'upah') {
    $pSql = 'SELECT p.id, p.worker_id, p.`date`, p.`time`, p.method, p.amount, p.note,
                    COALESCE(w.name, p.note, "Tukang / Pekerja") AS worker_name,
                    COALESCE(w.role, "Tukang") AS worker_role
             FROM uwang_worker_pays p
             LEFT JOIN uwang_workers w ON w.id = p.worker_id AND w.project_id = p.project_id
             WHERE p.project_id = :pid AND p.user_id = :uid';
    $pBind = [':pid' => $pid, ':uid' => $uid];
    if ($start !== null) {
        $pSql .= ' AND p.`date` >= :start';
        $pBind[':start'] = $start;
    }
    if ($end !== null) {
        $pSql .= ' AND p.`date` <= :end';
        $pBind[':end'] = $end;
    }
    if ($params['wk'] !== 'all') {
        $pSql .= ' AND p.worker_id = :wk';
        $pBind[':wk'] = $params['wk'];
    }
    $pSql .= ' ORDER BY p.`date` DESC, p.`time` DESC';
    $pStmt = $pdo->prepare($pSql);
    $pStmt->execute($pBind);
    $pays = $pStmt->fetchAll(PDO::FETCH_ASSOC) ?: [];
}

// Data material & log
$materials = [];
$mlogs = [];
if ($params['kind'] === 'barang') {
    $mStmt = $pdo->prepare(
        'SELECT id, name, category, unit, stock, minimum_stock
         FROM uwang_materials
         WHERE project_id = :pid AND user_id = :uid
         ORDER BY name ASC'
    );
    $mStmt->execute([':pid' => $pid, ':uid' => $uid]);
    $materials = $mStmt->fetchAll(PDO::FETCH_ASSOC) ?: [];

    $lSql = 'SELECT id, `date`, `type`, `name`, `qty`, `unit`, `price`, `party`, `note`
             FROM uwang_material_logs
             WHERE project_id = :pid AND user_id = :uid';
    $lBind = [':pid' => $pid, ':uid' => $uid];
    if ($start !== null) {
        $lSql .= ' AND `date` >= :start';
        $lBind[':start'] = $start;
    }
    if ($end !== null) {
        $lSql .= ' AND `date` <= :end';
        $lBind[':end'] = $end;
    }
    $lSql .= ' ORDER BY `date` DESC';
    $lStmt = $pdo->prepare($lSql);
    $lStmt->execute($lBind);
    $mlogs = $lStmt->fetchAll(PDO::FETCH_ASSOC) ?: [];
}

$printedAt = date('d M Y H:i') . ' WIB';
$downloadUrl = 'download.php?' . http_build_query([
    'project_id' => $pid,
    'kind' => $params['kind'],
    'period' => $params['period'],
    'from' => $params['from'],
    'to' => $params['to'],
    'mode' => $params['mode'],
    'wk' => $params['wk'],
    'format' => 'csv',
]);

$headingTitle = $params['kind'] === 'upah'
    ? 'REKAP UPAH TUKANG'
    : ($params['kind'] === 'barang' ? 'REKAP BARANG & MATERIAL' : 'REKAP MUTASI DANA');
?>
<!doctype html>
<html lang="id">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title><?= export_esc($headingTitle) ?> · <?= export_esc($project['name']) ?></title>
  <style>
    * { box-sizing: border-box; }
    body { margin: 0; font-family: system-ui, -apple-system, 'Segoe UI', sans-serif; background: #f1f5f9; color: #0f172a; }
    .toolbar { position: sticky; top: 0; z-index: 20; background: #fff; border-bottom: 1px solid #cbd5e1; padding: 12px 20px; }
    .toolbar-in { max-width: 1120px; margin: 0 auto; display: flex; flex-wrap: wrap; gap: 10px; align-items: center; justify-content: space-between; }
    .btn { display: inline-flex; align-items: center; gap: 6px; padding: 8px 14px; border-radius: 10px; border: 1.5px solid #0f172a; background: #fff; color: #0f172a; font-weight: 700; font-size: 13px; text-decoration: none; cursor: pointer; box-shadow: 2px 2px 0 #0f172a; }
    .btn.pri { background: #fbbf24; }
    .btn.dark { background: #0f172a; color: #fff; }
    .wrap { max-width: 1120px; margin: 18px auto; padding: 0 16px 32px; }
    .filter { background: #fff; border: 2px solid #0f172a; border-radius: 14px; padding: 14px; box-shadow: 3px 3px 0 #0f172a; margin-bottom: 18px; display: flex; flex-wrap: wrap; gap: 10px; align-items: end; }
    .field { display: flex; flex-direction: column; gap: 4px; font-size: 11px; font-weight: 700; color: #475569; text-transform: uppercase; }
    .field select, .field input { padding: 7px 10px; border: 1px solid #cbd5e1; border-radius: 8px; font-size: 13px; background: #fff; color: #0f172a; }
    .sheet { background: #fff; border: 2px solid #0f172a; border-radius: 16px; padding: 28px; box-shadow: 4px 4px 0 #0f172a; font-size: <?= (int)$pref['scale'] ?>%; }
    .doc-hd { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 12px; border-bottom: 2px solid #0f172a; padding-bottom: 14px; margin-bottom: 18px; }
    .doc-hd h1 { margin: 4px 0; font-size: 22px; }
    .kpis { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 10px; margin-bottom: 18px; }
    @media (max-width: 820px) { .kpis { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
    .kpi { border: 2px solid #0f172a; border-radius: 12px; padding: 10px 12px; }
    .kpi small { font-size: 10px; font-weight: 700; text-transform: uppercase; display: block; }
    .kpi b { font-size: 15px; display: block; margin-top: 4px; font-variant-numeric: tabular-nums; }
    .kpi.inc { background: #f0f9ff; color: #0369a1; }
    .kpi.exp { background: #fff1f2; color: #be123c; }
    .kpi.wage { background: #fffbeb; color: #92400e; }
    .kpi.mat { background: #f8fafc; color: #334155; }
    .kpi.bal { background: #ecfdf5; color: #047857; }
    table { width: 100%; border-collapse: collapse; font-size: 12px; }
    th, td { padding: 8px; border-bottom: 1px solid #e2e8f0; text-align: left; vertical-align: top; }
    th { background: #f1f5f9; border-top: 2px solid #0f172a; border-bottom: 2px solid #0f172a; }
    .num { text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums; font-weight: 700; }
    .pill { display: inline-block; padding: 2px 7px; border-radius: 6px; font-size: 10px; font-weight: 700; text-transform: uppercase; }
    .pill.inc { background: #dcfce7; color: #166534; }
    .pill.exp { background: #fee2e2; color: #991b1b; }
    .empty { text-align: center; padding: 30px; color: #64748b; border: 1px dashed #cbd5e1; border-radius: 12px; font-size: 13px; }
    .foot { margin-top: 28px; padding-top: 12px; border-top: 1px solid #cbd5e1; display: flex; justify-content: space-between; font-size: 12px; color: #475569; gap: 16px; flex-wrap: wrap; }
    @media print {
      .no-print { display: none !important; }
      body { background: #fff; }
      .wrap { margin: 0; padding: 0; max-width: none; }
      .sheet { border: none; box-shadow: none; padding: 0; }
    }
  </style>
</head>
<body>
  <div class="toolbar no-print">
    <div class="toolbar-in">
      <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap;">
        <a class="btn" href="https://uwang.mkverse.my.id/">← Kembali ke UWANG</a>
        <div>
          <div style="font-weight:800;font-size:14px;">UWANG Export Rekap</div>
          <div style="font-size:11px;color:#64748b;">
            <?= export_esc($user['display_name'] ?? $user['username'] ?? '') ?> · <?= export_esc($user['email'] ?? '') ?>
          </div>
        </div>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        <button class="btn pri" type="button" onclick="window.print()">Cetak / Save PDF</button>
        <a class="btn" href="<?= export_esc($downloadUrl) ?>">Download CSV</a>
      </div>
    </div>
  </div>

  <div class="wrap">
    <form class="filter no-print" method="get" action="index-export.php">
      <label class="field">
        Proyek
        <select name="project_id">
          <?php foreach ($ownedProjects as $op): ?>
            <option value="<?= export_esc($op['id']) ?>" <?= $op['id'] === $pid ? 'selected' : '' ?>>
              <?= export_esc($op['name']) ?>
            </option>
          <?php endforeach; ?>
        </select>
      </label>
      <label class="field">
        Jenis
        <select name="kind">
          <option value="mutasi" <?= $params['kind'] === 'mutasi' ? 'selected' : '' ?>>Mutasi Dana</option>
          <option value="upah" <?= $params['kind'] === 'upah' ? 'selected' : '' ?>>Upah Tukang</option>
          <option value="barang" <?= $params['kind'] === 'barang' ? 'selected' : '' ?>>Barang / Material</option>
        </select>
      </label>
      <label class="field">
        Periode
        <select name="period">
          <option value="all" <?= $params['period'] === 'all' ? 'selected' : '' ?>>Semua</option>
          <option value="month" <?= $params['period'] === 'month' ? 'selected' : '' ?>>Bulan Ini</option>
          <option value="range" <?= $params['period'] === 'range' ? 'selected' : '' ?>>Rentang Tanggal</option>
        </select>
      </label>
      <label class="field">
        Dari
        <input type="date" name="from" value="<?= export_esc($params['from']) ?>" />
      </label>
      <label class="field">
        Sampai
        <input type="date" name="to" value="<?= export_esc($params['to']) ?>" />
      </label>
      <?php if ($params['kind'] === 'upah'): ?>
      <label class="field">
        Tukang
        <select name="wk">
          <option value="all">Semua Tukang</option>
          <?php foreach ($workers as $w): ?>
            <option value="<?= export_esc($w['id']) ?>" <?= $params['wk'] === $w['id'] ? 'selected' : '' ?>>
              <?= export_esc($w['name']) ?>
            </option>
          <?php endforeach; ?>
        </select>
      </label>
      <?php endif; ?>
      <button class="btn dark" type="submit">Terapkan</button>
    </form>

    <article class="sheet">
      <div class="doc-hd">
        <div>
          <div style="font-size:11px;font-weight:700;color:#64748b;letter-spacing:1px;">UWANG · LAPORAN PROYEK</div>
          <h1><?= export_esc($headingTitle) ?></h1>
          <div style="font-size:14px;font-weight:700;color:#1d4ed8;"><?= export_esc(strtoupper((string)$project['name'])) ?></div>
        </div>
        <div style="text-align:right;font-size:12px;color:#475569;line-height:1.6;">
          <div>Periode: <strong style="color:#0f172a;"><?= export_esc($periodLabel) ?></strong></div>
          <div>Budget: <strong style="color:#0f172a;"><?= export_esc(export_rp($project['budget_amount'] ?? 0)) ?></strong></div>
          <div>Dicetak oleh: <strong style="color:#0f172a;"><?= export_esc($user['display_name'] ?? '-') ?></strong></div>
          <div>Waktu: <?= export_esc($printedAt) ?></div>
        </div>
      </div>

      <?php if ($params['kind'] === 'mutasi'): ?>
        <div class="kpis">
          <div class="kpi inc">
            <small>Dana Masuk</small>
            <b><?= export_esc(export_rp($sumIncome)) ?></b>
            <small style="margin-top:4px;font-weight:600;text-transform:none;">Belum dialokasi: <?= export_esc(export_rp($walletSummary['unallocated_income'])) ?></small>
          </div>
          <div class="kpi exp">
            <small>Pengeluaran Operasional</small>
            <b><?= export_esc(export_rp($walletSummary['operational_expense'])) ?></b>
            <small style="margin-top:4px;font-weight:600;text-transform:none;">Saldo pos: <?= export_esc(export_rp($walletSummary['operational_balance'])) ?></small>
          </div>
          <div class="kpi wage">
            <small>Pengeluaran Upah Kerja</small>
            <b><?= export_esc(export_rp($walletSummary['wage_expense'])) ?></b>
            <small style="margin-top:4px;font-weight:600;text-transform:none;">Saldo pos: <?= export_esc(export_rp($walletSummary['wage_balance'])) ?></small>
          </div>
          <div class="kpi mat"><small>Bahan / Material</small><b><?= export_esc(export_rp($sumMaterial)) ?></b></div>
          <div class="kpi bal"><small>Sisa Saldo</small><b><?= ($sumBalance < 0 ? '-' : '') . export_esc(export_rp(abs($sumBalance))) ?></b></div>
        </div>

        <?php if (count($transactions) === 0): ?>
          <div class="empty">Tidak ada transaksi pada periode ini. Pilih periode "Semua" untuk melihat seluruh riwayat proyek.</div>
        <?php else: ?>
          <table>
            <thead>
              <tr>
                <th>No</th>
                <th>Tanggal &amp; Jam</th>
                <th>Kategori</th>
                <th>Keterangan / Pihak</th>
                <th class="num">Jumlah (Rp)</th>
              </tr>
            </thead>
            <tbody>
              <?php foreach ($transactions as $idx => $t):
                $isInc = strtolower((string)$t['type']) === 'income';
              ?>
                <tr>
                  <td><?= $idx + 1 ?></td>
                  <td style="white-space:nowrap;"><?= export_esc($t['date'] ?? '-') ?><?= !empty($t['time']) ? ', ' . export_esc($t['time']) : '' ?></td>
                  <td><span class="pill <?= $isInc ? 'inc' : 'exp' ?>"><?= export_esc($t['category'] ?? '-') ?></span></td>
                  <td>
                    <div style="font-weight:600;"><?= export_esc($t['note'] ?? '-') ?></div>
                    <?php if (!empty($t['party'])): ?><div style="font-size:11px;color:#64748b;"><?= export_esc($t['party']) ?></div><?php endif; ?>
                  </td>
                  <td class="num" style="color:<?= $isInc ? '#15803d' : '#be123c' ?>;">
                    <?= $isInc ? '+' : '-' ?><?= export_esc(export_rp($t['amount'] ?? 0)) ?>
                  </td>
                </tr>
              <?php endforeach; ?>
            </tbody>
          </table>
        <?php endif; ?>
      <?php elseif ($params['kind'] === 'upah'): ?>
        <?php if (count($pays) === 0): ?>
          <div class="empty">Belum ada data pembayaran upah pada periode/filter ini.</div>
        <?php else: ?>
          <table>
            <thead>
              <tr>
                <th>No</th>
                <th>Tanggal &amp; Jam</th>
                <th>Nama Pekerja</th>
                <th>Jabatan</th>
                <th>Metode / Catatan</th>
                <th class="num">Nominal (Rp)</th>
              </tr>
            </thead>
            <tbody>
              <?php foreach ($pays as $idx => $p): ?>
                <tr>
                  <td><?= $idx + 1 ?></td>
                  <td style="white-space:nowrap;"><?= export_esc($p['date'] ?? '-') ?><?= !empty($p['time']) ? ', ' . export_esc($p['time']) : '' ?></td>
                  <td style="font-weight:600;"><?= export_esc($p['worker_name'] ?? 'Tukang / Pekerja') ?></td>
                  <td><?= export_esc($p['worker_role'] ?? 'Tukang') ?></td>
                  <td><?= export_esc($p['method'] ?? 'Tunai') ?><?= !empty($p['note']) ? ' · ' . export_esc($p['note']) : '' ?></td>
                  <td class="num" style="color:#be123c;">-<?= export_esc(export_rp($p['amount'] ?? 0)) ?></td>
                </tr>
              <?php endforeach; ?>
            </tbody>
          </table>
        <?php endif; ?>
      <?php else: ?>
        <h3 style="margin:0 0 8px;font-size:14px;">Stok Material Saat Ini (<?= count($materials) ?>)</h3>
        <?php if (count($materials) === 0): ?>
          <div class="empty" style="margin-bottom:16px;">Belum ada data stok material.</div>
        <?php else: ?>
          <table style="margin-bottom:18px;">
            <thead>
              <tr><th>No</th><th>Material</th><th>Kategori</th><th class="num">Stok</th><th class="num">Minimum</th></tr>
            </thead>
            <tbody>
              <?php foreach ($materials as $idx => $m): ?>
                <tr>
                  <td><?= $idx + 1 ?></td>
                  <td style="font-weight:600;"><?= export_esc($m['name'] ?? '-') ?></td>
                  <td><?= export_esc($m['category'] ?? '-') ?></td>
                  <td class="num"><?= export_esc($m['stock'] ?? 0) ?> <?= export_esc($m['unit'] ?? '') ?></td>
                  <td class="num" style="color:#64748b;"><?= export_esc($m['minimum_stock'] ?? 0) ?> <?= export_esc($m['unit'] ?? '') ?></td>
                </tr>
              <?php endforeach; ?>
            </tbody>
          </table>
        <?php endif; ?>

        <h3 style="margin:0 0 8px;font-size:14px;">Riwayat Mutasi Barang (<?= count($mlogs) ?>)</h3>
        <?php if (count($mlogs) === 0): ?>
          <div class="empty">Belum ada riwayat mutasi barang pada periode ini.</div>
        <?php else: ?>
          <table>
            <thead>
              <tr><th>No</th><th>Tanggal</th><th>Status</th><th>Material</th><th class="num">Jumlah</th><th>Pihak / Catatan</th></tr>
            </thead>
            <tbody>
              <?php foreach ($mlogs as $idx => $l): ?>
                <tr>
                  <td><?= $idx + 1 ?></td>
                  <td><?= export_esc($l['date'] ?? '-') ?></td>
                  <td><?= export_esc(strtoupper((string)($l['type'] ?? ''))) ?></td>
                  <td style="font-weight:600;"><?= export_esc($l['name'] ?? '-') ?></td>
                  <td class="num"><?= export_esc($l['qty'] ?? 0) ?> <?= export_esc($l['unit'] ?? '') ?></td>
                  <td><?= export_esc($l['party'] ?? '-') ?><?= !empty($l['note']) ? ' · ' . export_esc($l['note']) : '' ?></td>
                </tr>
              <?php endforeach; ?>
            </tbody>
          </table>
        <?php endif; ?>
      <?php endif; ?>

      <div class="foot">
        <div>Dicetak melalui UWANG · <?= export_esc($printedAt) ?> · Kertas <?= export_esc($pref['paper']) ?> (<?= export_esc($pref['orientation']) ?>)</div>
        <div style="text-align:center;min-width:160px;">
          <div>Dicetak oleh,</div>
          <div style="height:36px;"></div>
          <div style="font-weight:700;color:#0f172a;border-top:1px solid #94a3b8;padding-top:4px;"><?= export_esc($user['display_name'] ?? 'Pengawas') ?></div>
          <div style="font-size:11px;"><?= export_esc($user['role_title'] ?? 'Pengawas lapangan') ?></div>
        </div>
      </div>
    </article>
  </div>
</body>
</html>
