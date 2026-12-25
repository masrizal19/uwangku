export interface User {
  id: string;
  username: string;
  email?: string;
  email_verified?: boolean;
  display_name: string;
  role_title?: string;
}

export interface StoredUser extends User {
  pin: string;
}

export interface Project {
  id: string;
  user_id: string;
  name: string;
  budget_amount: number;
  wallet_id: string;
  status: 'active' | 'archived';
  start_date?: string;
  end_date?: string;
  description?: string;
}

export type ExpenseGroup = 'operational' | 'material' | 'labor';

export interface Transaction {
  id: string;
  user_id: string;
  project_id: string;
  wallet_id: string;
  type: 'income' | 'expense';
  amount: number;
  category: string;
  expense_group?: ExpenseGroup | string;
  party: string;
  method: string;
  date: string;
  time: string;
  note: string;
  display_order: number;
  reference_id: string | null;
  receipt_url?: string | null;
  receipt_id?: string | null;
  import_hash?: string | null;
  status?: string;
  created_at?: string;
  updated_at?: string;
}

export type TxSortField = 'created' | 'name' | 'date' | 'type' | 'amount';
export type TxSortDir = 'asc' | 'desc';

export interface TxSortPreference {
  sort: TxSortField;
  dir: TxSortDir;
}

export type BulkDeleteKind = 'tx' | 'pay' | 'mlog';

export interface BulkDeleteItem {
  id: string;
  kind: BulkDeleteKind;
}

export interface MaterialItem {
  id: string;
  project_id: string;
  name: string;
  category: string;
  unit: string;
  stock: number;
  minimum_stock: number;
}

export interface MaterialTx {
  id: string;
  project_id: string;
  material_id: string;
  name: string;
  type: 'in' | 'out' | 'used';
  qty: number;
  unit: string;
  price: number;
  party: string;
  date: string;
  note: string;
}

export interface Worker {
  id: string;
  project_id: string;
  name: string;
  role: string;
  wage: number;
  phone?: string;
  is_active?: boolean;
}

export interface WorkerPayment {
  id: string;
  project_id: string;
  worker_id: string;
  worker_name?: string;
  worker_role?: string;
  note?: string;
  amount: number;
  method: string;
  date: string;
  time: string;
  week: string;
  import_hash?: string | null;
}

export interface DailyReport {
  id: string;
  project_id: string;
  date: string;
  weather: string;
  crew: number;
  work: string;
  mats: string;
  issues: string;
  note: string;
}

export interface ReceiptRecord {
  id: string;
  transaction_id?: string;
  project_id?: string;
  url: string;
  file_name?: string;
  mime_type?: string;
  created_at?: string;
}

export interface Database {
  users: StoredUser[];
  projects: Project[];
  transactions: Transaction[];
  materials: MaterialItem[];
  material_tx: MaterialTx[];
  workers: Worker[];
  worker_payments: WorkerPayment[];
  daily_reports: DailyReport[];
}

export interface ProjectBundle {
  tx: Transaction[];
  mats: MaterialItem[];
  mlog: MaterialTx[];
  workers: Worker[];
  pays: WorkerPayment[];
  reports: DailyReport[];
}

export interface SyncResult {
  user?: User | null;
  projects: Project[];
  activeProjectId: string | null;
  bundle: ProjectBundle;
  summary?: Record<string, unknown> | null;
}

export type WalletBucket = 'operational' | 'material' | 'wage';

export interface WalletAllocation {
  id: string;
  project_id: string;
  target_bucket: WalletBucket;
  amount: number;
  date: string;
  note?: string;
  created_at?: string;
}

export interface WalletSummary {
  project_id: string;
  total_income: number;
  total_expense: number;
  operational_expense: number;
  material_expense: number;
  wage_expense: number;
  operational_allocated: number;
  material_allocated: number;
  wage_allocated: number;
  unallocated_income: number;
  cash_balance: number;
  operational_balance: number;
  material_balance: number;
  wage_balance: number;
  remaining_balance: number;
  source: 'server' | 'computed';
  allocations?: WalletAllocation[];
}

export interface AuthActionResult {
  user?: User | null;
  token?: string;
  requiresVerification?: boolean;
  email?: string;
  message?: string;
}

export type PageKey = 'home' | 'fin' | 'mat' | 'wrk' | 'rep' | 'prj' | 'rekap';
export type FinanceFilter = 'all' | 'income' | 'expense' | 'material' | 'wage';
export type RekapPeriodMode =
  | 'all'
  | 'today'
  | 'week'
  | 'project_week'
  | 'month'
  | 'year'
  | 'custom';
export type RekapCategoryKey =
  | 'all'
  | 'income'
  | 'expense'
  | 'material'
  | 'wage'
  | 'transport'
  | 'operational'
  | 'other';

export type FormKind =
  | 'tx'
  | 'income'
  | 'expense'
  | 'min'
  | 'mout'
  | 'mused'
  | 'wage'
  | 'report'
  | 'worker'
  | 'project'
  | 'edittx'
  | 'editpay'
  | 'editlog'
  | 'editmat'
  | 'editworker'
  | 'editreport'
  | 'editprj'
  | 'allocate';

export interface FieldOption {
  value: string;
  label: string;
}

export interface SheetField {
  n: string;
  l: string;
  t?: 'text' | 'number' | 'currency' | 'select' | 'date' | 'time' | 'textarea' | 'checkbox' | 'email' | 'file';
  r?: boolean;
  v?: string | number | boolean;
  o?: (string | FieldOption)[];
  accept?: string;
}

export interface SheetSaveResult {
  message?: string;
  bad?: boolean;
}

export interface SheetConfig {
  title: string;
  intro?: string;
  fields: SheetField[];
  label?: string;
  danger?: boolean;
  onSave: (
    values: Record<string, string | number | boolean | File | null>,
  ) => Promise<void | SheetSaveResult>;
}

export interface NotifItem {
  color: string;
  icon: IconName;
  text: string;
  action: () => void;
}

export type NotificationGroup = 'income' | 'payment' | 'wage' | 'wallet';

export interface ServerNotificationItem {
  id: string;
  project_id: string;
  group: NotificationGroup;
  title: string;
  description: string;
  amount?: number;
  timestamp?: string;
  severity?: 'ok' | 'warn' | 'bad' | 'info';
  target_bucket?: WalletBucket;
  reference_id?: string;
}

export type IconName =
  | 'grid'
  | 'wallet'
  | 'list'
  | 'cal'
  | 'chart'
  | 'bell'
  | 'search'
  | 'users'
  | 'uplus'
  | 'gear'
  | 'box'
  | 'folder'
  | 'chat'
  | 'chev'
  | 'right'
  | 'plus'
  | 'arrow'
  | 'info'
  | 'dots'
  | 'edit'
  | 'trash'
  | 'down'
  | 'up'
  | 'out'
  | 'tool'
  | 'warn'
  | 'scale';
