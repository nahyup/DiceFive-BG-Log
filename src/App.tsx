import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { AlertTriangle, RefreshCw, Loader2 } from 'lucide-react';
import Layout from './components/Layout';
import Dashboard from './pages/Dashboard';
import GameCollection from './pages/GameCollection';
import PlayLog from './pages/PlayLog';
import Statistics from './pages/Statistics';
import PlayerManagement from './pages/PlayerManagement';
import GameRecommend from './pages/GameRecommend';
import Story from './pages/Story';
import { useBoardGameStore } from './store/useBoardGameStore';

function App() {
  const hasHydrated = useBoardGameStore((state) => state._hasHydrated);
  const isLoading = useBoardGameStore((state) => state._isLoading);
  const loadError = useBoardGameStore((state) => state._loadError);
  const hydrateFromServer = useBoardGameStore((state) => state.hydrateFromServer);

  if (loadError) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-surface-100 dark:bg-surface-900 p-6">
        <div className="bg-white dark:bg-surface-800 border border-red-200 dark:border-red-900/50 rounded-2xl shadow-lg max-w-md w-full p-6 text-center space-y-4">
          <div className="w-12 h-12 rounded-full bg-red-100 dark:bg-red-900/30 text-red-600 dark:text-red-400 flex items-center justify-center mx-auto">
            <AlertTriangle size={24} />
          </div>
          <div className="space-y-1">
            <h1 className="text-lg font-display font-bold text-surface-900 dark:text-white">
              데이터를 불러오지 못했습니다
            </h1>
            <p className="text-sm text-surface-500 dark:text-surface-400">
              데이터 보호를 위해 서버 연결이 복구되기 전에는 앱을 열지 않습니다.
            </p>
            <p className="text-xs font-mono text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-900/20 px-3 py-2 rounded-lg mt-2 break-all">
              {loadError}
            </p>
          </div>
          <button
            onClick={() => void hydrateFromServer()}
            disabled={isLoading}
            className="btn btn-primary w-full justify-center"
          >
            <RefreshCw size={16} className={isLoading ? 'animate-spin' : ''} />
            <span>다시 시도</span>
          </button>
        </div>
      </div>
    );
  }

  if (!hasHydrated) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-surface-100 dark:bg-surface-900 text-surface-500 gap-2">
        <Loader2 size={20} className="animate-spin text-primary-600" />
        <span className="text-sm font-medium">데이터 불러오는 중...</span>
      </div>
    );
  }

  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Layout />}>
          <Route index element={<Dashboard />} />
          <Route path="collection" element={<GameCollection />} />
          <Route path="players" element={<PlayerManagement />} />
          <Route path="play-log" element={<PlayLog />} />
          <Route path="statistics" element={<Statistics />} />
          <Route path="recommend" element={<GameRecommend />} />
          <Route path="story" element={<Story />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}

export default App;
