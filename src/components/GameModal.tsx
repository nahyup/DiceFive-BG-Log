import { useState, useEffect } from 'react';
import { useBoardGameStore, type Game, type GameStatus, type ExpansionRef } from '../store/useBoardGameStore';
import { X, Sparkles, Plus, Trash2, Loader2 } from 'lucide-react';
import ImageUpload from './ImageUpload';
import { formatBggUrl, lookupBggInfo, extractBggId } from '../lib/bggUtils';

function mergePlayerRanges(base: string, ext: string): string | null {
  const parseNum = (s: string) => {
    const g = s.trim().match(/^(\d+)(?:\s*-\s*(\d+))?$/);
    if (!g) return null;
    return { min: Number(g[1]), max: g[2] ? Number(g[2]) : Number(g[1]) };
  };
  const a = parseNum(base);
  const b = parseNum(ext);
  if (!b) return null;
  if (!a) return ext.trim();
  return `${Math.min(a.min, b.min)}-${Math.max(a.max, b.max)}`;
}

interface GameModalProps {
  isOpen: boolean;
  onClose: () => void;
  gameToEdit?: Game | null;
}

export default function GameModal({ isOpen, onClose, gameToEdit }: GameModalProps) {
  const { games, addGame, updateGame } = useBoardGameStore();
  const [error, setError] = useState<string | null>(null);
  const [isFetchingBgg, setIsFetchingBgg] = useState(false);
  const [bggStatusMsg, setBggStatusMsg] = useState<{ text: string; isError: boolean } | null>(null);
  const [expBggInput, setExpBggInput] = useState('');
  const [expTitleInput, setExpTitleInput] = useState('');
  const [isLookingUpExp, setIsLookingUpExp] = useState(false);
  const [expStatusMsg, setExpStatusMsg] = useState<{ text: string; isError: boolean } | null>(null);
  
  const [formData, setFormData] = useState<{
    title: string;
    subtitle: string;
    publishedYear: number;
    players: string;
    duration: number | string;
    weight: number;
    imageUrl: string;
    status: GameStatus;
    bggUrl: string;
    expansions: ExpansionRef[];
  }>({
    title: '',
    subtitle: '',
    publishedYear: new Date().getFullYear(),
    players: '',
    duration: 60,
    weight: 2.5,
    imageUrl: '',
    status: 'Owned',
    bggUrl: '',
    expansions: []
  });

  useEffect(() => {
    setError(null);
    setBggStatusMsg(null);
    setExpBggInput('');
    setExpTitleInput('');
    setExpStatusMsg(null);
    setIsLookingUpExp(false);
    if (gameToEdit) {
      setFormData({
        title: gameToEdit.title,
        subtitle: gameToEdit.subtitle || '',
        publishedYear: gameToEdit.publishedYear || new Date().getFullYear(),
        players: gameToEdit.players,
        duration: gameToEdit.duration ?? 60,
        weight: gameToEdit.weight,
        imageUrl: gameToEdit.imageUrl,
        status: gameToEdit.status || 'Owned',
        bggUrl: gameToEdit.bggUrl || '',
        expansions: gameToEdit.expansions || []
      });
    } else {
      setFormData({
        title: '',
        subtitle: '',
        publishedYear: new Date().getFullYear(),
        players: '',
        duration: 60,
        weight: 2.5,
        imageUrl: '',
        status: 'Owned',
        bggUrl: '',
        expansions: []
      });
    }
  }, [gameToEdit, isOpen]);

  if (!isOpen) return null;

  const handleAutoFillBgg = async () => {
    if (!formData.bggUrl.trim()) return;
    setIsFetchingBgg(true);
    setBggStatusMsg(null);

    try {
      const info = await lookupBggInfo(formData.bggUrl, games, { liveOnly: Boolean(gameToEdit) });
      if (info) {
        setFormData(prev => ({
          ...prev,
          title: info.title || prev.title,
          subtitle: info.subtitle !== undefined && info.subtitle !== '' ? info.subtitle : prev.subtitle,
          publishedYear: info.publishedYear || prev.publishedYear,
          players: info.players || prev.players,
          duration: info.duration || prev.duration,
          weight: info.weight || prev.weight,
          imageUrl: info.imageUrl || prev.imageUrl,
          bggUrl: info.bggUrl || formatBggUrl(prev.bggUrl) || prev.bggUrl
        }));

        if (info.title || info.players || info.duration) {
          setBggStatusMsg({ text: '✨ BGG 정보(제목, 인원, 시간, 난이도 등)를 성공적으로 불러왔습니다!', isError: false });
        } else {
          setBggStatusMsg({ text: '✅ BGG 링크를 인식했습니다. 상세 정보를 찾지 못해 아래 필드를 직접 입력해 주세요.', isError: false });
        }
      } else {
        setBggStatusMsg({ text: '⚠️ 올바른 BGG ID 숫자(예: 342942) 또는 URL을 입력해 주세요.', isError: true });
      }
    } catch {
      setBggStatusMsg({ text: '⚠️ BGG 정보를 불러오는 중 오류가 발생했습니다.', isError: true });
    } finally {
      setIsFetchingBgg(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    
    // Check for duplicates (title or BGG ID)
    const normalizedTitle = formData.title.trim().toLowerCase();
    const isDuplicateTitle = games.some(g =>
      g.title.toLowerCase() === normalizedTitle && g.id !== gameToEdit?.id
    );

    if (isDuplicateTitle) {
      setError('A game with this title is already registered.');
      return;
    }

    const formattedBgg = formatBggUrl(formData.bggUrl) || formData.bggUrl.trim();
    const inputBggId = extractBggId(formattedBgg);
    if (inputBggId) {
      const isDuplicateBgg = games.some(
        g => (g.id === inputBggId || extractBggId(g.bggUrl) === inputBggId) && g.id !== gameToEdit?.id
      );
      if (isDuplicateBgg) {
        setError(`A game with BGG ID ${inputBggId} is already registered.`);
        return;
      }
    }

    const payload = {
      ...formData,
      bggUrl: formattedBgg
    };

    if (gameToEdit) {
      updateGame(gameToEdit.id, payload);
    } else {
      addGame(payload);
    }
    onClose();
  };

  const handleLookupExpansion = async () => {
    const id = extractBggId(expBggInput);
    if (!id) {
      setExpStatusMsg({ text: '⚠️ 올바른 BGG ID 또는 링크를 입력하세요.', isError: true });
      return;
    }
    setExpStatusMsg(null);
    setIsLookingUpExp(true);
    try {
      const info = await lookupBggInfo(id, games, { liveOnly: true });
      if (info?.title) {
        setExpTitleInput(info.title);
        const koHint = info.subtitle ? ` (${info.subtitle})` : '';
        setExpStatusMsg({ text: `✅ ${info.title}${koHint} 정보를 찾았습니다.`, isError: false });
      } else {
        setExpStatusMsg({ text: '⚠️ BGG 정보를 찾지 못했습니다. 제목을 직접 입력하세요.', isError: true });
      }
    } finally {
      setIsLookingUpExp(false);
    }
  };

  const handleAddExpansion = async () => {
    const id = extractBggId(expBggInput);
    const rawTitle = expTitleInput.trim();
    if (!id && !rawTitle) {
      setExpStatusMsg({ text: '⚠️ BGG ID/링크 또는 제목을 하나 이상 입력하세요.', isError: true });
      return;
    }
    if (id && formData.expansions.some(e => e.bggId === id)) {
      setExpStatusMsg({ text: '⚠️ 이미 추가된 확장판입니다.', isError: true });
      return;
    }
    let title = rawTitle;
    let merged: string | null = null;
    if (id) {
      setIsLookingUpExp(true);
      try {
        const info = await lookupBggInfo(id, games, { liveOnly: true });
        if (!rawTitle && info?.title) title = info.title;
        if (info?.players) merged = mergePlayerRanges(formData.players, info.players);
        if (!info?.title && !rawTitle) {
          setExpStatusMsg({ text: `⚠️ BGG ${id} 정보를 찾지 못해 제목 없이 추가합니다.`, isError: true });
        }
      } finally {
        setIsLookingUpExp(false);
      }
    }
    const next = [...formData.expansions, { bggId: id || '', title: title || undefined }];
    setFormData(fd => ({
      ...fd,
      expansions: next,
      players: merged ? merged : fd.players
    }));
    const summary = `✅ 추가됨: ${title || 'BGG #' + id}${merged ? ` · 인원 ${formData.players || '?'} → ${merged}` : ''}`;
    setExpBggInput('');
    setExpTitleInput('');
    setExpStatusMsg({ text: summary, isError: false });
  };

  return (
    <div className="fixed inset-0 bg-surface-900/40 dark:bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-4">
      <div className="bg-white dark:bg-surface-800 rounded-2xl w-full max-w-md shadow-xl overflow-y-auto max-h-[90vh] animate-in fade-in zoom-in-95 duration-200">
        <div className="flex justify-between items-center p-5 border-b border-surface-200 dark:border-surface-700">
          <h3 className="text-xl font-display font-semibold">
            {gameToEdit ? 'Edit Game' : 'Add New Game'}
          </h3>
          <button onClick={onClose} className="text-surface-500 hover:text-surface-700 dark:hover:text-surface-300 transition-colors">
            <X size={20} />
          </button>
        </div>
        
        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {error && (
            <div className="flex items-center gap-2 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 text-red-600 dark:text-red-400 text-sm font-medium px-4 py-3 rounded-xl">
              <span>⚠️</span> {error}
            </div>
          )}

          {/* BGG Auto-Fill Quick Section */}
          <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/20 space-y-2">
            <label className="label text-amber-900 dark:text-amber-300 font-bold flex justify-between items-center text-xs">
              <span>BGG ID / 링크로 정보 자동 채우기</span>
              {isFetchingBgg && (
                <span className="text-xs text-amber-600 dark:text-amber-400 font-normal animate-pulse flex items-center gap-1">
                  <Sparkles size={12} className="animate-spin" /> 불러오는 중...
                </span>
              )}
            </label>
            <div className="flex gap-2">
              <input 
                type="text" 
                className="input text-sm flex-1 bg-white dark:bg-surface-900" 
                value={formData.bggUrl}
                onChange={(e) => {
                  setFormData({...formData, bggUrl: e.target.value});
                  if (bggStatusMsg) setBggStatusMsg(null);
                }}
                placeholder="예: 342942 또는 https://boardgamegeek.com/boardgame/342942"
              />
              <button
                type="button"
                onClick={handleAutoFillBgg}
                disabled={!formData.bggUrl.trim() || isFetchingBgg}
                className="px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold shrink-0 flex items-center gap-1.5 transition-colors disabled:opacity-50 shadow-xs cursor-pointer"
              >
                <Sparkles size={14} />
                <span>정보 불러오기</span>
              </button>
            </div>
            {bggStatusMsg && (
              <p className={`text-[11px] font-medium ${bggStatusMsg.isError ? 'text-red-500' : 'text-emerald-700 dark:text-emerald-400'}`}>
                {bggStatusMsg.text}
              </p>
            )}
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="label">Game Title</label>
              <input 
                required
                type="text" 
                className={`input ${error ? 'border-red-500 focus:border-red-500 focus:ring-red-500/20' : ''}`} 
                value={formData.title}
                onChange={(e) => {
                  setFormData({...formData, title: e.target.value});
                  if (error) setError(null);
                }}
                placeholder="e.g. Catan"
              />
              {error && <p className="text-red-500 text-sm mt-1">{error}</p>}
            </div>
            
            <div>
              <label className="label">Subtitle (Korean Title)</label>
              <input 
                type="text" 
                className="input" 
                value={formData.subtitle}
                onChange={(e) => setFormData({...formData, subtitle: e.target.value})}
                placeholder="예) 카탄"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="label">Published Year</label>
              <input 
                required
                type="number" 
                min="1000"
                max="2100"
                className="input" 
                value={formData.publishedYear}
                onChange={(e) => setFormData({...formData, publishedYear: Number(e.target.value)})}
                placeholder="e.g. 1995"
              />
            </div>
          </div>
          
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="label">Players</label>
              <input 
                required
                type="text" 
                className="input" 
                value={formData.players}
                onChange={(e) => setFormData({...formData, players: e.target.value})}
                placeholder="e.g. 2-4"
              />
            </div>
            <div>
              <label className="label">Duration (min)</label>
              <input 
                required
                type="text" 
                className="input" 
                value={formData.duration}
                onChange={(e) => {
                  const val = e.target.value;
                  const num = Number(val);
                  const parsed = !isNaN(num) && val.trim() !== '' ? num : val;
                  setFormData({...formData, duration: parsed});
                }}
                placeholder="e.g. 60 or 45-60"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="label">Complexity/Weight (1.0 - 5.0)</label>
              <input 
                required
                type="number" 
                min="1.0"
                max="5.0"
                step="0.01"
                className="input" 
                value={formData.weight}
                onChange={(e) => setFormData({...formData, weight: Number(e.target.value)})}
              />
            </div>
            <div>
              <label className="label">Status</label>
              <select
                className="input"
                value={formData.status}
                onChange={(e) => setFormData({...formData, status: e.target.value as GameStatus})}
              >
                <option value="Owned">Owned</option>
                <option value="Owned by Friends">Owned by Friends</option>
                <option value="Wishlist">Wishlist</option>
                <option value="Preorder">Preorder</option>
                <option value="None">None</option>
              </select>
            </div>
          </div>

          <div>
            <label className="label">Expansions</label>
            {formData.expansions.length > 0 && (
              <div className="space-y-2 mb-3">
                {formData.expansions.map((exp, idx) => (
                  <div key={idx} className="flex items-center justify-between gap-2 bg-surface-50 dark:bg-surface-800/50 border border-surface-200 dark:border-surface-700 rounded-lg px-3 py-2">
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="text-[11px] font-semibold text-primary-700 dark:text-primary-300 bg-primary-50 dark:bg-primary-900/30 px-1.5 py-0.5 rounded">+ 확장</span>
                      <span className="text-sm truncate">{exp.title || `BGG #${exp.bggId}`}</span>
                      {exp.bggId && (
                        <a
                          href={`https://boardgamegeek.com/boardgame/${exp.bggId}`}
                          target="_blank"
                          rel="noreferrer"
                          className="text-[11px] text-surface-400 hover:text-primary-600 shrink-0"
                        >
                          BGG {exp.bggId}
                        </a>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => setFormData({ ...formData, expansions: formData.expansions.filter((_, i) => i !== idx) })}
                      className="p-1 text-surface-400 hover:text-rose-600 rounded-md hover:bg-rose-50 dark:hover:bg-rose-900/30 shrink-0"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                ))}
              </div>
            )}
            <div className="bg-surface-50 dark:bg-surface-800/50 rounded-xl border border-surface-200 dark:border-surface-700 p-3 space-y-2">
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  className="input flex-1"
                  value={expBggInput}
                  onChange={(e) => setExpBggInput(e.target.value)}
                  placeholder="BGG ID or link (e.g. 2146)"
                />
                <button
                  type="button"
                  onClick={handleLookupExpansion}
                  disabled={isLookingUpExp}
                  className="btn btn-secondary shrink-0"
                >
                  {isLookingUpExp ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />}
                  조회
                </button>
              </div>
              <input
                type="text"
                className="input"
                value={expTitleInput}
                onChange={(e) => setExpTitleInput(e.target.value)}
                placeholder="확장판 제목 (자동 채움 또는 직접 입력)"
              />
              <button
                type="button"
                onClick={handleAddExpansion}
                className="btn btn-secondary w-full justify-center"
              >
                <Plus size={14} /> 확장판 추가
              </button>
              <p className="text-[11px] text-surface-400">
                확장의 인원 정보가 있으면 위 Players 값에 자동 반영됩니다. 직접 입력 시 제목만 저장할 수도 있습니다.
              </p>
              {expStatusMsg && (
                <p className={`text-[11px] font-medium ${expStatusMsg.isError ? 'text-rose-600' : 'text-primary-600'}`}>
                  {expStatusMsg.text}
                </p>
              )}
            </div>
          </div>

          <div className="space-y-4">
            <h4 className="font-medium text-surface-900 dark:text-white">Game Image</h4>
            <div className="bg-surface-50 dark:bg-surface-800/50 p-4 rounded-xl border border-surface-200 dark:border-surface-700 space-y-4">
              <ImageUpload
                multiple={false}
                value={formData.imageUrl}
                onChange={(url) => setFormData({ ...formData, imageUrl: Array.isArray(url) ? url[0] : url })}
              />
              <div className="flex items-center gap-3">
                <div className="h-px bg-surface-200 dark:bg-surface-700 flex-1"></div>
                <span className="text-xs font-semibold text-surface-400 uppercase tracking-widest">OR ENTER URL</span>
                <div className="h-px bg-surface-200 dark:bg-surface-700 flex-1"></div>
              </div>
              <div>
                <input 
                  type="text" 
                  className="input text-sm" 
                  value={formData.imageUrl}
                  onChange={(e) => setFormData({...formData, imageUrl: e.target.value})}
                  placeholder="e.g. /uploads/image.jpg or https://example.com/image.jpg"
                />
              </div>
            </div>
          </div>

          <div className="pt-4 flex justify-end gap-3">
            <button type="button" onClick={onClose} className="btn btn-ghost">Cancel</button>
            <button type="submit" className="btn btn-primary">
              {gameToEdit ? 'Save Changes' : 'Add Game'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
