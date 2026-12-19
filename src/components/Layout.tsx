import { Outlet, NavLink } from 'react-router-dom';
import {
  LayoutDashboard,
  Library,
  PenSquare,
  BarChart3,
  Dice5,
  Dices,
  Download,
  Upload,
  Users,
  Menu,
  X,
  Sparkles,
  AlertTriangle,
  RefreshCw,
  CheckCircle2,
  Loader2,
  Save,
} from 'lucide-react';
import { useRef, useState } from 'react';
import clsx from 'clsx';
import {
  useBoardGameStore,
  SCHEMA_VERSION,
  normalizePersistedData,
  type PersistedBoardGameData,
} from '../store/useBoardGameStore';

export default function Layout() {
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [pendingImport, setPendingImport] = useState<{
    fileName: string;
    data: PersistedBoardGameData;
  } | null>(null);
  const [importError, setImportError] = useState<string | null>(null);

  const navItems = [
    { to: '/', icon: LayoutDashboard, label: 'Dashboard' },
    { to: '/collection', icon: Library, label: 'Collection' },
    { to: '/players', icon: Users, label: 'Players' },
    { to: '/play-log', icon: PenSquare, label: 'Play Log' },
    { to: '/statistics', icon: BarChart3, label: 'Statistics' },
    { to: '/recommend', icon: Dices, label: 'Recommend' },
    { to: '/story', icon: Sparkles, label: 'Story' },
  ];

  const fileInputRef = useRef<HTMLInputElement>(null);
  const store = useBoardGameStore();

  const handleExport = () => {
    const data = {
      version: SCHEMA_VERSION,
      exportedAt: new Date().toISOString(),
      games: store.games,
      players: store.players,
      logs: store.logs,
      stories: store.stories,
    };
    const jsonString = JSON.stringify(data, null, 2);
    const blob = new Blob([jsonString], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `dice-five-backup-${new Date().toISOString().split('T')[0]}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleImport = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setImportError(null);

    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const content = e.target?.result as string;
        const parsed = JSON.parse(content);
        const result = normalizePersistedData(parsed);
        if (result.error || !result.data) {
          setImportError(result.error || '유효하지 않은 백업 파일입니다.');
          return;
        }
        setPendingImport({ fileName: file.name, data: result.data });
      } catch {
        setImportError('JSON 파일을 파싱하는 중 오류가 발생했습니다.');
      }
    };
    reader.readAsText(file);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const confirmImport = () => {
    if (!pendingImport) return;
    store.importData(pendingImport.data);
    setPendingImport(null);
  };

  return (
    <div className="flex h-screen w-full bg-surface-100 dark:bg-surface-900 overflow-hidden">
      {/* Mobile Backdrop */}
      {isMobileMenuOpen && (
        <div
          className="fixed inset-0 bg-black/50 z-20 md:hidden"
          onClick={() => setIsMobileMenuOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={clsx(
          'w-64 bg-white dark:bg-surface-800 border-r border-surface-200 dark:border-surface-700 flex flex-col transition-all duration-300 z-30',
          'fixed md:static inset-y-0 left-0 transform',
          isMobileMenuOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'
        )}
      >
        <div className="p-6 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="bg-primary-600 p-2 rounded-xl text-white shadow-md shadow-primary-500/20">
              <Dice5 size={24} strokeWidth={2.5} />
            </div>
            <h1 className="text-xl font-display font-bold text-surface-900 dark:text-white">Dice Five</h1>
          </div>
          <button
            className="md:hidden p-2 text-surface-500 hover:bg-surface-100 dark:hover:bg-surface-700 transition-colors rounded-lg"
            onClick={() => setIsMobileMenuOpen(false)}
          >
            <X size={20} />
          </button>
        </div>

        <nav className="flex-1 px-4 py-6 space-y-1.5 overflow-y-auto">
          {navItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              onClick={() => setIsMobileMenuOpen(false)}
              className={({ isActive }) =>
                clsx(
                  'flex items-center gap-3 px-4 py-3 rounded-xl font-medium transition-all duration-200',
                  isActive
                    ? 'bg-primary-50 text-primary-700 dark:bg-primary-900/40 dark:text-primary-300'
                    : 'text-surface-600 hover:bg-surface-100 hover:text-surface-900 dark:text-surface-400 dark:hover:bg-surface-800/50 dark:hover:text-surface-200'
                )
              }
            >
              <item.icon size={20} />
              {item.label}
            </NavLink>
          ))}
        </nav>

        {/* Data Management Footer */}
        <div className="p-4 border-t border-surface-200 dark:border-surface-700 space-y-2">
          <div className="px-2 flex items-center justify-between mb-1">
            <p className="text-xs font-semibold text-surface-500 uppercase tracking-wider">Data</p>
            <span className="text-[11px] flex items-center gap-1 text-surface-400" title={`Revision #${store._revision}`}>
              {store._saveStatus === 'saving' && (
                <>
                  <Loader2 size={12} className="animate-spin text-primary-500" />
                  <span className="text-primary-600 dark:text-primary-400">Saving...</span>
                </>
              )}
              {store._saveStatus === 'saved' && (
                <>
                  <CheckCircle2 size={12} className="text-emerald-500" />
                  <span className="text-emerald-600 dark:text-emerald-400">Saved</span>
                </>
              )}
              {(store._saveStatus === 'error' || store._saveStatus === 'conflict') && (
                <>
                  <AlertTriangle size={12} className="text-red-500" />
                  <span className="text-red-600 dark:text-red-400">
                    {store._saveStatus === 'conflict' ? 'Conflict' : 'Error'}
                  </span>
                </>
              )}
              {store._saveStatus === 'idle' && <span>rev #{store._revision}</span>}
            </span>
          </div>
          <button
            onClick={handleExport}
            className="w-full flex items-center gap-3 px-4 py-2.5 rounded-xl font-medium text-surface-600 hover:bg-surface-100 hover:text-surface-900 transition-colors dark:text-surface-400 dark:hover:bg-surface-800/50 dark:hover:text-surface-200"
          >
            <Download size={18} />
            <span className="text-sm">Export Data</span>
          </button>

          <input
            type="file"
            accept=".json"
            className="hidden"
            ref={fileInputRef}
            onChange={handleImport}
          />
          <button
            onClick={() => fileInputRef.current?.click()}
            className="w-full flex items-center gap-3 px-4 py-2.5 rounded-xl font-medium text-surface-600 hover:bg-surface-100 hover:text-surface-900 transition-colors dark:text-surface-400 dark:hover:bg-surface-800/50 dark:hover:text-surface-200"
          >
            <Upload size={18} />
            <span className="text-sm">Import Data</span>
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 flex flex-col h-full overflow-hidden relative">
        {/* Mobile Header */}
        <header className="md:hidden flex items-center justify-between p-4 bg-white dark:bg-surface-800 border-b border-surface-200 dark:border-surface-700 z-10">
          <div className="flex items-center gap-2">
            <Dice5 size={24} className="text-primary-600" />
            <h1 className="text-lg font-display font-bold text-surface-900 dark:text-white">Dice Five</h1>
          </div>
          <button
            onClick={() => setIsMobileMenuOpen(true)}
            className="p-2 text-surface-600 hover:bg-surface-100 rounded-lg dark:text-surface-400 dark:hover:bg-surface-700 transition-colors"
          >
            <Menu size={24} />
          </button>
        </header>

        {/* Save Conflict / Error Banner */}
        {(store._saveStatus === 'conflict' || store._saveStatus === 'error') && (
          <div
            className={clsx(
              'px-4 py-3 border-b flex flex-wrap items-center justify-between gap-3 text-sm z-10',
              store._saveStatus === 'conflict'
                ? 'bg-amber-50 dark:bg-amber-950/60 border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200'
                : 'bg-red-50 dark:bg-red-950/60 border-red-200 dark:border-red-800 text-red-900 dark:text-red-200'
            )}
          >
            <div className="flex items-center gap-2">
              <AlertTriangle size={16} className="shrink-0" />
              <span className="font-medium">{store._saveError}</span>
            </div>
            <div className="flex items-center gap-2">
              {store._saveStatus === 'conflict' ? (
                <>
                  <button
                    onClick={() => void store.reloadFromServer()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white dark:bg-surface-800 border border-amber-300 dark:border-amber-700 text-xs font-bold hover:bg-amber-100 dark:hover:bg-amber-900/40 transition-colors"
                  >
                    <RefreshCw size={13} />
                    최신 데이터 불러오기
                  </button>
                  <button
                    onClick={() => void store.forceSave()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold transition-colors"
                  >
                    <Save size={13} />
                    내 변경사항 강제 저장
                  </button>
                </>
              ) : (
                <button
                  onClick={() => void store.retrySave()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-bold transition-colors"
                >
                  <RefreshCw size={13} />
                  다시 저장
                </button>
              )}
            </div>
          </div>
        )}

        {/* Import Error Banner */}
        {importError && (
          <div className="px-4 py-3 border-b bg-red-50 dark:bg-red-950/60 border-red-200 dark:border-red-800 text-red-900 dark:text-red-200 flex items-center justify-between gap-3 text-sm">
            <div className="flex items-center gap-2">
              <AlertTriangle size={16} className="shrink-0" />
              <span>{importError}</span>
            </div>
            <button onClick={() => setImportError(null)} className="p-1 hover:bg-red-100 dark:hover:bg-red-900/40 rounded">
              <X size={16} />
            </button>
          </div>
        )}

        <div className="flex-1 overflow-x-hidden overflow-y-auto bg-surface-100/50 dark:bg-surface-900/50 p-6 lg:p-10">
          <div className="max-w-6xl mx-auto">
            <Outlet />
          </div>
        </div>
      </main>

      {/* Import Confirmation Modal */}
      {pendingImport && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-surface-900/50 backdrop-blur-sm">
          <div className="bg-white dark:bg-surface-800 rounded-2xl shadow-xl w-full max-w-md border border-surface-200 dark:border-surface-700 overflow-hidden">
            <div className="p-6 space-y-4">
              <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-xl bg-amber-100 dark:bg-amber-900/30 text-amber-600 dark:text-amber-400">
                  <Upload size={20} />
                </div>
                <div>
                  <h3 className="text-lg font-display font-bold text-surface-900 dark:text-white">
                    백업 데이터 가져오기
                  </h3>
                  <p className="text-xs text-surface-500 truncate max-w-[260px]">{pendingImport.fileName}</p>
                </div>
              </div>

              <p className="text-sm text-surface-600 dark:text-surface-300">
                현재 데이터를 아래 백업 내용으로 교체합니다. 기존 데이터는 서버 백업 폴더에 자동 보관됩니다.
              </p>

              <div className="grid grid-cols-2 gap-2 text-xs bg-surface-50 dark:bg-surface-900/50 p-3.5 rounded-xl border border-surface-200 dark:border-surface-700">
                <div>
                  <span className="text-surface-500">Games:</span>{' '}
                  <strong className="text-surface-900 dark:text-white">{pendingImport.data.games.length}</strong>
                  <span className="text-surface-400"> (현재 {store.games.length})</span>
                </div>
                <div>
                  <span className="text-surface-500">Players:</span>{' '}
                  <strong className="text-surface-900 dark:text-white">{pendingImport.data.players.length}</strong>
                  <span className="text-surface-400"> (현재 {store.players.length})</span>
                </div>
                <div>
                  <span className="text-surface-500">Logs:</span>{' '}
                  <strong className="text-surface-900 dark:text-white">{pendingImport.data.logs.length}</strong>
                  <span className="text-surface-400"> (현재 {store.logs.length})</span>
                </div>
                <div>
                  <span className="text-surface-500">Stories:</span>{' '}
                  <strong className="text-surface-900 dark:text-white">{pendingImport.data.stories.length}</strong>
                  <span className="text-surface-400"> (현재 {store.stories.length})</span>
                </div>
              </div>

              <div className="flex gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setPendingImport(null)}
                  className="flex-1 btn btn-secondary justify-center"
                >
                  취소
                </button>
                <button
                  type="button"
                  onClick={confirmImport}
                  className="flex-1 btn btn-primary justify-center"
                >
                  가져오기 적용
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
