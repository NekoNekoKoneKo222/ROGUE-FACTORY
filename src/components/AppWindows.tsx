import React, { useEffect, useRef, useState } from 'react';
import {
  APP_META,
  BROWSER_SHOP_ITEMS,
  TERMINAL_COSTS,
  WEAPON_DEFS,
} from '../shared/constants';
import { getFusionLabel } from '../shared/fusion';
import {
  AppCommand,
  AppType,
  CommandResult,
  PlayerSnapshot,
  ProcessEntry,
  WindowSnapshot,
} from '../shared/types';
import { Play, Square, Trash2, X, Minimize2, Maximize2, RotateCcw } from 'lucide-react';

interface AppWindowsProps {
  activeApp: AppType;
  linkedWindow: WindowSnapshot | null;
  me: PlayerSnapshot | null;
  onClose: () => void;
  onSelectApp: (app: AppType) => void;
  onCommand: (cmd: AppCommand) => Promise<CommandResult>;
  onFetchProcesses: () => Promise<ProcessEntry[]>;
}

const SHAPE_LABEL: Record<'rect' | 'circle' | 'line', string> = {
  rect: '四角形',
  circle: '円',
  line: '線',
};

export function AppWindows({
  activeApp,
  linkedWindow,
  me,
  onClose,
  onSelectApp,
  onCommand,
  onFetchProcesses,
}: AppWindowsProps) {
  const [feedback, setFeedback] = useState<{ ok: boolean; msg: string } | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [paintShape, setPaintShape] = useState<'rect' | 'circle' | 'line'>('rect');
  const [paintColor, setPaintColor] = useState('#EC4899');
  const [paintW, setPaintW] = useState(80);
  const [paintH, setPaintH] = useState(54);
  const drawingRef = useRef(false);

  const [noteText, setNoteText] = useState('システムエラー！');
  const [calcExpr, setCalcExpr] = useState('(12 + 9) * 2');
  const [calcHistory, setCalcHistory] = useState<string[]>([]);
  const [fuseA, setFuseA] = useState<string | null>(null);
  const [fuseB, setFuseB] = useState<string | null>(null);
  const [termInput, setTermInput] = useState('');
  const [termLog, setTermLog] = useState<string[]>([
    'BREAK OS 仮想ターミナル v1.0',
    '「help」で使えるコマンド一覧を表示します。',
  ]);
  const [procs, setProcs] = useState<ProcessEntry[]>([]);

  useEffect(() => {
    setFeedback(null);
    if (activeApp === 'TASK_MANAGER') {
      onFetchProcesses().then(setProcs);
    }
  }, [activeApp, onFetchProcesses]);

  useEffect(() => {
    if (activeApp === 'PAINT' && canvasRef.current) {
      const ctx = canvasRef.current.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#0F172A';
        ctx.fillRect(0, 0, canvasRef.current.width, canvasRef.current.height);
        ctx.strokeStyle = paintColor;
        ctx.lineWidth = 3;
        if (paintShape === 'rect') {
          ctx.fillStyle = paintColor + '44';
          ctx.fillRect(90 - paintW / 2, 56 - paintH / 2, paintW, paintH);
          ctx.strokeRect(90 - paintW / 2, 56 - paintH / 2, paintW, paintH);
        } else if (paintShape === 'circle') {
          ctx.beginPath();
          ctx.arc(90, 56, Math.min(paintW, paintH) / 2, 0, Math.PI * 2);
          ctx.fillStyle = paintColor + '44';
          ctx.fill();
          ctx.stroke();
        } else {
          ctx.beginPath();
          ctx.moveTo(90 - paintW / 2, 56);
          ctx.lineTo(90 + paintW / 2, 56);
          ctx.stroke();
        }
      }
    }
  }, [activeApp, paintShape, paintColor, paintW, paintH]);

  const runCmd = async (cmd: AppCommand) => {
    const res = await onCommand(cmd);
    setFeedback({ ok: res.ok, msg: res.message });
    if (activeApp === 'TASK_MANAGER') {
      const updated = await onFetchProcesses();
      setProcs(updated);
    }
    return res;
  };

  const drawAtClientPoint = (clientX: number, clientY: number) => {
    if (!canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const ctx = canvasRef.current.getContext('2d');
    if (!ctx) return;
    const x = ((clientX - rect.left) / Math.max(1, rect.width)) * canvasRef.current.width;
    const y = ((clientY - rect.top) / Math.max(1, rect.height)) * canvasRef.current.height;
    ctx.fillStyle = paintColor;
    ctx.beginPath();
    ctx.arc(x, y, 4, 0, Math.PI * 2);
    ctx.fill();
  };

  const handleCanvasDraw = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return;
    drawAtClientPoint(e.clientX, e.clientY);
  };

  const handleCanvasTouchDraw = (e: React.TouchEvent<HTMLCanvasElement>) => {
    if (e.touches.length === 0) return;
    e.stopPropagation();
    const t = e.touches[0];
    drawAtClientPoint(t.clientX, t.clientY);
  };

  const meta = APP_META[activeApp];
  const inv = me?.inventory ?? [];
  const itemA = inv.find((i) => i.uid === fuseA);
  const itemB = inv.find((i) => i.uid === fuseB);
  const fusionPreview = itemA && itemB ? getFusionLabel(itemA.weaponId, itemB.weaponId) : null;

  return (
    <div
      className="pointer-events-auto absolute top-14 right-4 z-30 w-[395px] max-w-[calc(100vw-2rem)] rounded-lg border border-slate-600/80 bg-[#F1F5F9] text-slate-900 shadow-2xl overflow-hidden"
      onMouseDown={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
      onTouchStart={(e) => e.stopPropagation()}
    >
      {/* タイトルバー */}
      <div className="flex items-center justify-between bg-[#0F172A] px-3 py-2 text-slate-100">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className="inline-block w-2.5 h-2.5 rounded-sm shrink-0"
            style={{ backgroundColor: meta.color }}
          />
          <span className="text-xs font-semibold tracking-wide truncate">
            {meta.title}
          </span>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {linkedWindow && (
            <>
              <button
                type="button"
                title="ウィンドウを最小化"
                onClick={() => runCmd({ kind: 'WINDOW_ACTION', windowId: linkedWindow.id, action: 'MINIMIZE' })}
                className="p-1 rounded hover:bg-slate-700 text-slate-300"
              >
                <Minimize2 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                title="最大化（投擲35ダメージ）"
                onClick={() => runCmd({ kind: 'WINDOW_ACTION', windowId: linkedWindow.id, action: 'MAXIMIZE' })}
                className="p-1 rounded hover:bg-slate-700 text-slate-300"
              >
                <Maximize2 className="w-3.5 h-3.5" />
              </button>
            </>
          )}
          <button
            type="button"
            title="ステージに再起動"
            onClick={() => runCmd({ kind: 'WINDOW_ACTION', windowId: activeApp, action: 'RELAUNCH' })}
            className="p-1 rounded hover:bg-slate-700 text-slate-300"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded hover:bg-red-600 text-slate-300 hover:text-white"
            aria-label="アプリを閉じる"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* アプリ切替タブ */}
      <div className="flex items-center gap-0.5 overflow-x-auto bg-slate-200/90 px-1.5 py-1 border-b border-slate-300">
        {(Object.keys(APP_META) as AppType[]).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => onSelectApp(t)}
            className={`px-2 py-1 text-[10px] font-semibold rounded whitespace-nowrap shrink-0 transition-colors ${
              activeApp === t
                ? 'bg-[#0F172A] text-white'
                : 'text-slate-700 hover:bg-slate-300'
            }`}
          >
            {APP_META[t].short}
          </button>
        ))}
      </div>

      {/* 本文 */}
      <div className="p-3 space-y-3 max-h-[55dvh] sm:max-h-[385px] overflow-y-auto touch-scroll">
        {activeApp === 'PAINT' && (
          <div className="space-y-2.5">
            <p className="text-xs text-slate-600">
              描いた図形を物理オブジェクトとして実体化します（消費エネルギー15）。
            </p>
            <canvas
              ref={canvasRef}
              width={180}
              height={112}
              onMouseDown={() => { drawingRef.current = true; }}
              onMouseUp={() => { drawingRef.current = false; }}
              onMouseLeave={() => { drawingRef.current = false; }}
              onMouseMove={handleCanvasDraw}
              onTouchStart={(e) => { drawingRef.current = true; handleCanvasTouchDraw(e); }}
              onTouchMove={handleCanvasTouchDraw}
              onTouchEnd={() => { drawingRef.current = false; }}
              style={{ touchAction: 'none' }}
              className="w-full h-28 rounded border border-slate-400 cursor-crosshair bg-slate-900"
            />
            <div className="flex items-center gap-1.5">
              {(['rect', 'circle', 'line'] as const).map((sh) => (
                <button
                  key={sh}
                  type="button"
                  onClick={() => setPaintShape(sh)}
                  className={`flex-1 py-1.5 text-xs font-medium rounded border transition-colors ${
                    paintShape === sh
                      ? 'bg-[#0F172A] text-white border-[#0F172A]'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                  }`}
                >
                  {SHAPE_LABEL[sh]}
                </button>
              ))}
              <input
                type="color"
                value={paintColor}
                onChange={(e) => setPaintColor(e.target.value)}
                className="w-9 h-8 rounded border border-slate-300 cursor-pointer"
                aria-label="図形の色"
              />
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs font-mono">
              <label className="space-y-1">
                <span>幅: {paintW}px</span>
                <input type="range" min={30} max={140} value={paintW} onChange={(e) => setPaintW(Number(e.target.value))} className="w-full" />
              </label>
              <label className="space-y-1">
                <span>高さ: {paintH}px</span>
                <input type="range" min={24} max={100} value={paintH} onChange={(e) => setPaintH(Number(e.target.value))} className="w-full" />
              </label>
            </div>
            <button
              type="button"
              onClick={() => runCmd({ kind: 'PAINT_SPAWN', shape: paintShape, w: paintW, h: paintH, color: paintColor })}
              className="w-full py-2 bg-orange-500 hover:bg-orange-600 text-white font-semibold text-xs rounded transition-colors"
            >
              図形を実体化する
            </button>
          </div>
        )}

        {activeApp === 'NOTEPAD' && (
          <div className="space-y-2.5">
            <p className="text-xs text-slate-600">
              入力した文字を弾丸として照準方向へ発射します。文字数が多いほど大きく高威力になります。
            </p>
            <textarea
              value={noteText}
              onChange={(e) => setNoteText(e.target.value.slice(0, 28))}
              rows={2}
              className="w-full p-2 text-sm font-mono bg-white border border-slate-300 rounded focus:outline-none focus:ring-2 focus:ring-blue-500"
              placeholder="発射する文字を入力..."
            />
            <div className="flex items-center justify-between text-[11px] font-mono text-slate-600 tabular-nums">
              <span>{noteText.length}/28文字</span>
              <span>消費EN: {Math.round(Math.min(35, Math.max(8, 6 + noteText.length * 1.4)))}</span>
            </div>
            <button
              type="button"
              onClick={() => runCmd({ kind: 'NOTEPAD_FIRE', text: noteText })}
              className="w-full py-2 bg-blue-600 hover:bg-blue-700 text-white font-semibold text-xs rounded transition-colors"
            >
              文字弾を発射
            </button>
          </div>
        )}

        {activeApp === 'CALCULATOR' && (
          <div className="space-y-2.5">
            <p className="text-xs text-slate-600">
              安全な四則演算で一時強化を得ます（消費EN15）。偶数で攻撃力、奇数で速度、42/100で全強化。
            </p>
            <div className="flex gap-1.5">
              <input
                type="text"
                value={calcExpr}
                onChange={(e) => setCalcExpr(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    runCmd({ kind: 'CALC_EVAL', expr: calcExpr }).then((res) => {
                      setCalcHistory((h) => [`${calcExpr} -> ${res.message}`, ...h].slice(0, 4));
                    });
                  }
                }}
                className="flex-1 px-2.5 py-2 text-sm font-mono bg-white border border-slate-300 rounded focus:outline-none focus:ring-2 focus:ring-amber-500"
                placeholder="例: (6 * 7)"
              />
              <button
                type="button"
                onClick={() => {
                  runCmd({ kind: 'CALC_EVAL', expr: calcExpr }).then((res) => {
                    setCalcHistory((h) => [`${calcExpr} -> ${res.message}`, ...h].slice(0, 4));
                  });
                }}
                className="px-4 py-2 bg-amber-500 hover:bg-amber-600 text-slate-950 font-semibold text-xs rounded"
              >
                計算
              </button>
            </div>
            <div className="flex flex-wrap gap-1">
              {['6*7', '10^2', '15+6', '22*2'].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setCalcExpr(preset)}
                  className="px-2 py-1 text-[11px] font-mono bg-slate-200 hover:bg-slate-300 rounded text-slate-800"
                >
                  {preset}
                </button>
              ))}
            </div>
            {calcHistory.length > 0 && (
              <div className="bg-slate-900 text-amber-300 font-mono text-[11px] p-2 rounded space-y-1">
                {calcHistory.map((line, i) => (
                  <div key={i} className="truncate">{line}</div>
                ))}
              </div>
            )}
          </div>
        )}

        {activeApp === 'EXPLORER' && (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between text-xs text-slate-600">
              <span>所持ファイル ({inv.length}/6)</span>
              <span>2つ選んで合成</span>
            </div>
            {inv.length === 0 ? (
              <div className="py-5 text-center text-xs text-slate-500 border border-dashed border-slate-300 rounded">
                ファイルがありません。ステージ上のアイコンを拾ってください。
              </div>
            ) : (
              <div className="space-y-1.5">
                {inv.map((item) => {
                  const def = WEAPON_DEFS[item.weaponId];
                  const isEq = me?.equippedWeapon === item.weaponId;
                  const isSel = fuseA === item.uid || fuseB === item.uid;
                  return (
                    <div
                      key={item.uid}
                      className={`flex items-center justify-between gap-2 p-2 rounded border ${
                        isSel ? 'bg-orange-50 border-orange-500' : 'bg-white border-slate-300'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          if (fuseA === item.uid) setFuseA(null);
                          else if (fuseB === item.uid) setFuseB(null);
                          else if (!fuseA) setFuseA(item.uid);
                          else setFuseB(item.uid);
                        }}
                        className="flex-1 text-left min-w-0"
                      >
                        <div className="flex items-center gap-1.5 text-xs font-semibold truncate">
                          <span className="font-mono" style={{ color: def.color }}>{def.ext}</span>
                          <span className="truncate">{def.name}</span>
                        </div>
                        <div className="text-[10px] text-slate-500 truncate">{def.desc}</div>
                      </button>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => runCmd({ kind: 'EXPLORER_EQUIP', uid: item.uid })}
                          className={`px-2 py-1 text-[10px] font-semibold rounded ${
                            isEq ? 'bg-blue-600 text-white' : 'bg-slate-200 hover:bg-slate-300 text-slate-800'
                          }`}
                        >
                          {isEq ? '装備中' : '装備'}
                        </button>
                        <button
                          type="button"
                          onClick={() => runCmd({ kind: 'EXPLORER_DROP', uid: item.uid })}
                          className="p-1 text-slate-500 hover:text-red-600"
                          title="ドロップ"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
            <div className="pt-1 border-t border-slate-300 flex items-center justify-between gap-2">
              <div className="text-[11px] font-mono text-slate-700 truncate">
                {fusionPreview ? `-> ${fusionPreview}` : '例: .txt+.zip / .png+.gif'}
              </div>
              <button
                type="button"
                disabled={!fuseA || !fuseB}
                onClick={async () => {
                  if (!fuseA || !fuseB) return;
                  const res = await runCmd({ kind: 'EXPLORER_FUSE', uidA: fuseA, uidB: fuseB });
                  if (res.ok) {
                    setFuseA(null);
                    setFuseB(null);
                  }
                }}
                className="px-3 py-1.5 bg-orange-500 hover:bg-orange-600 disabled:bg-slate-300 text-white text-xs font-semibold rounded whitespace-nowrap shrink-0"
              >
                合成する
              </button>
            </div>
          </div>
        )}

        {activeApp === 'TERMINAL' && (
          <div className="space-y-2">
            <div className="h-44 overflow-y-auto bg-[#0F172A] text-emerald-400 font-mono text-[11px] p-2.5 rounded space-y-1">
              {termLog.map((line, i) => (
                <div key={i} className="whitespace-pre-wrap break-words">{line}</div>
              ))}
            </div>
            <div className="flex gap-1.5">
              <input
                type="text"
                value={termInput}
                onChange={(e) => setTermInput(e.target.value)}
                onKeyDown={async (e) => {
                  if (e.key === 'Enter' && termInput.trim()) {
                    const cmd = termInput.trim();
                    setTermInput('');
                    if (cmd.toLowerCase() === 'clear') {
                      setTermLog(['BREAK OS 仮想ターミナル v1.0']);
                      return;
                    }
                    const res = await runCmd({ kind: 'TERMINAL_CMD', command: cmd });
                    setTermLog((l) => [...l, `> ${cmd}`, `  ${res.message}`].slice(-18));
                  }
                }}
                className="flex-1 px-2.5 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded focus:outline-none focus:ring-2 focus:ring-emerald-500"
                placeholder="コマンド入力（例: repair self）"
              />
              <button
                type="button"
                onClick={async () => {
                  if (!termInput.trim()) return;
                  const cmd = termInput.trim();
                  setTermInput('');
                  const res = await runCmd({ kind: 'TERMINAL_CMD', command: cmd });
                  setTermLog((l) => [...l, `> ${cmd}`, `  ${res.message}`].slice(-18));
                }}
                className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded"
              >
                実行
              </button>
            </div>
            <div className="flex flex-wrap gap-1">
              {Object.keys(TERMINAL_COSTS).map((c) => (
                <button
                  key={c}
                  type="button"
                  title={TERMINAL_COSTS[c].desc}
                  onClick={async () => {
                    const res = await runCmd({ kind: 'TERMINAL_CMD', command: c });
                    setTermLog((l) => [...l, `> ${c}`, `  ${res.message}`].slice(-18));
                  }}
                  className="px-2 py-1 text-[10px] font-mono bg-slate-200 hover:bg-slate-300 rounded text-slate-800"
                >
                  {c}
                </button>
              ))}
            </div>
          </div>
        )}

        {activeApp === 'TASK_MANAGER' && (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between text-xs text-slate-600">
              <span>自分の稼働中プロセス ({procs.length})</span>
              <button
                type="button"
                onClick={() => onFetchProcesses().then(setProcs)}
                className="text-blue-600 hover:underline font-medium"
              >
                更新
              </button>
            </div>
            {procs.length === 0 ? (
              <div className="py-6 text-center text-xs text-slate-500 border border-dashed border-slate-300 rounded">
                生成したウィンドウ・図形・音楽プロセスはありません。
              </div>
            ) : (
              <div className="divide-y divide-slate-200 border border-slate-300 rounded bg-white">
                {procs.map((pr) => (
                  <div key={pr.pid} className="flex items-center justify-between px-2.5 py-2 text-xs">
                    <div className="min-w-0">
                      <div className="font-mono font-semibold truncate">{pr.name}</div>
                      <div className="text-[10px] text-slate-500 tabular-nums">
                        {pr.kind} · {pr.memoryMb} MB · HP {pr.hp}/{pr.maxHp}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => runCmd({ kind: 'TASK_KILL', pid: pr.pid })}
                      className="px-2 py-1 bg-red-600 hover:bg-red-700 text-white text-[10px] font-semibold rounded shrink-0"
                    >
                      終了
                    </button>
                  </div>
                ))}
              </div>
            )}
            <p className="text-[10px] text-slate-500">
              保護ポリシー: 敵プレイヤー本体は強制終了できません。
            </p>
          </div>
        )}

        {activeApp === 'BROWSER' && (
          <div className="space-y-2">
            <div className="flex items-center justify-between px-2.5 py-1.5 bg-slate-200 rounded font-mono text-[11px] text-slate-700">
              <span>break://mart.local/store</span>
              <span className="font-bold text-amber-700 tabular-nums">{me?.cycles ?? 0} C</span>
            </div>
            <div className="grid grid-cols-1 gap-1.5">
              {BROWSER_SHOP_ITEMS.map((item) => {
                const canAfford = (me?.cycles ?? 0) >= item.cost;
                return (
                  <div key={item.id} className="flex items-center justify-between gap-2 p-2 bg-white border border-slate-300 rounded">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold truncate">{item.name}</div>
                      <div className="text-[10px] text-slate-500 truncate">{item.desc}</div>
                    </div>
                    <button
                      type="button"
                      disabled={!canAfford}
                      onClick={() => runCmd({ kind: 'BROWSER_BUY', itemId: item.id })}
                      className="px-2.5 py-1 bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 text-white text-[11px] font-mono font-semibold rounded whitespace-nowrap shrink-0 tabular-nums"
                    >
                      {item.cost} C
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {activeApp === 'MEDIA_PLAYER' && (
          <div className="space-y-3">
            <p className="text-xs text-slate-600">
              音楽を再生している間、一定間隔で周囲にノックバック音波を発生させます。
            </p>
            <div className="p-4 rounded bg-[#0F172A] text-slate-100 flex items-center justify-between">
              <div>
                <div className="font-mono text-xs text-purple-300">TRACK 01</div>
                <div className="font-semibold text-sm">カーネルビート (180 BPM)</div>
                <div className="text-[11px] text-slate-400">
                  状態: {me?.mediaPlaying ? '再生中 · 音波発生' : '停止中'}
                </div>
              </div>
              <button
                type="button"
                onClick={() => runCmd({ kind: 'MEDIA_TOGGLE', playing: !me?.mediaPlaying })}
                className={`p-3 rounded-lg transition-colors ${
                  me?.mediaPlaying ? 'bg-purple-600 hover:bg-purple-700' : 'bg-slate-700 hover:bg-slate-600'
                }`}
                aria-label={me?.mediaPlaying ? '再生停止' : '再生開始'}
              >
                {me?.mediaPlaying ? <Square className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4 fill-current" />}
              </button>
            </div>
          </div>
        )}

        {feedback && (
          <div
            className={`px-2.5 py-1.5 rounded text-[11px] font-mono ${
              feedback.ok ? 'bg-emerald-100 text-emerald-900 border border-emerald-300' : 'bg-red-100 text-red-900 border border-red-300'
            }`}
          >
            {feedback.msg}
          </div>
        )}
      </div>
    </div>
  );
}
