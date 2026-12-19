import { ArrowLeft } from 'lucide-react';

interface HowToPlayScreenProps {
  onBack: () => void;
}

export function HowToPlayScreen({ onBack }: HowToPlayScreenProps) {
  return (
    <div className="absolute inset-0 bg-[#F5F4EE]/95 flex flex-col p-4 sm:p-8 overflow-hidden">
      <div className="max-w-4xl w-full mx-auto flex flex-col h-full">
        <div className="flex items-center justify-between gap-4 pb-3 border-b-2 border-[#111113]">
          <button
            type="button"
            onClick={onBack}
            className="ink-btn bg-[#F5F4EE] text-[#111113] h-10 px-4 flex items-center gap-2 text-sm font-bold whitespace-nowrap"
          >
            <ArrowLeft size={16} />
            <span>戻る</span>
          </button>
          <h2 className="font-display text-2xl sm:text-3xl">HOW TO PLAY</h2>
          <div className="w-20" />
        </div>

        <div className="ink-scroll flex-1 py-6 grid grid-cols-1 md:grid-cols-2 gap-5 items-start text-xs sm:text-sm leading-relaxed">
          <section className="ink-box p-5">
            <h3 className="font-display text-lg mb-3">基本ルール</h3>
            <ul className="space-y-1.5 text-[#27272A]">
              <li>HPは最大100。HPが0になるか場外へ落ちると脱落。</li>
              <li>「衝撃蓄積値」が溜まるほど吹き飛び距離が大きくなる。</li>
              <li>1ラウンド最大30秒。最後の生き残りが1ポイント獲得。</li>
              <li>先に5ポイント先取、または5分終了時の最多得点が優勝（同点はサドンデス）。</li>
              <li>試合前に15秒間で武器を1種類だけ選択。強い衝撃で落とすが拾い直し・奪い取り可能。</li>
            </ul>
          </section>

          <section className="ink-box p-5">
            <h3 className="font-display text-lg mb-3">PC操作 / タッチ操作</h3>
            <dl className="grid grid-cols-2 gap-y-1.5 gap-x-3 text-xs">
              <dt className="font-mono-num font-bold">A / D (←/→)</dt>
              <dd>左右移動</dd>
              <dt className="font-mono-num font-bold">Space (W / ↑)</dt>
              <dd>ジャンプ</dd>
              <dt className="font-mono-num font-bold">マウス</dt>
              <dd>照準・腕の向き</dd>
              <dt className="font-mono-num font-bold">左クリック</dt>
              <dd>攻撃・武器振り（素手時はメインパンチ）</dd>
              <dt className="font-mono-num font-bold">右クリック</dt>
              <dd>つかみ（長押しでつかみ・離して投げ）</dd>
              <dt className="font-mono-num font-bold">Q</dt>
              <dd>武器固有能力（SUCTION: ON/OFF）</dd>
              <dt className="font-mono-num font-bold">R</dt>
              <dd>武器モード切替（SUCTION / WEIGHT / BONELESS / PAINT / ICE など）</dd>
              <dt className="font-mono-num font-bold">E</dt>
              <dd>白黒反転（CD 5秒）</dd>
              <dt className="font-mono-num font-bold">Shift</dt>
              <dd>自発的脱力（回避・転がり）</dd>
              <dt className="font-mono-num font-bold">F</dt>
              <dd>武器を拾う / 照準方向へ投げる</dd>
              <dt className="font-mono-num font-bold">Esc</dt>
              <dd>一時停止・メニュー</dd>
            </dl>
            <div className="mt-3 pt-2.5 border-t border-[#111113]/15 text-[11px] text-[#27272A] space-y-1">
              <div className="font-bold text-[#111113]">タッチ操作（直感スティック）</div>
              <p>左スティック：触れた位置が中心になり左右移動。上へ倒すとジャンプ。</p>
              <p>ATK / SKILL：タップで最寄りの敵を自動照準して発動、ドラッグで方向を指定して離すと発動（中央に戻して取消）。</p>
              <p>つかみ：長押しでつかみ、ドラッグで投げ方向を決めて離すと投擲。</p>
            </div>
          </section>

          <section className="ink-box p-5">
            <h3 className="font-display text-lg mb-3">COLOR AWAKENING</h3>
            <p className="text-xs text-[#52525B] mb-2.5">
              全員共通の色彩率はラウンドをまたいで維持されます。攻撃・衝突・投げ・地形破壊・武器能力で上昇します。
            </p>
            <ul className="space-y-1.5 text-xs">
              <li><span className="font-mono-num font-bold">0% MONOCHROME</span> — 完全モノクロ・基本性能のみ</li>
              <li><span className="font-mono-num font-bold text-[#14805A]">25% FIRST COLOR</span> — 武器と攻撃インクに色が付く</li>
              <li><span className="font-mono-num font-bold text-[#1D56B8]">50% AWAKENING</span> — 選手と地形が着色・能力強化・BGM追加</li>
              <li><span className="font-mono-num font-bold text-[#D95D1E]">75% COLOR CHAOS</span> — 背景と空まで色が広がりインク増加</li>
              <li><span className="font-mono-num font-bold text-[#D93829]">100% FULL COLOR</span> — 世界が完全着色・全41武器が完全覚醒</li>
              <li><span className="font-mono-num font-bold text-[#B91C1C]">OVERCOLOR</span> — 終盤・サドンデス発動。吹っ飛び約1.4倍＆足場崩壊</li>
            </ul>
          </section>

          <section className="ink-box p-5">
            <h3 className="font-display text-lg mb-3">白黒反転能力 (E)</h3>
            <div className="space-y-2.5 text-xs">
              <div className="p-3 bg-[#111113] text-[#F5F4EE]">
                <div className="font-display text-sm mb-0.5">BLACK 状態</div>
                <p>重量増加・吹き飛び耐性上昇・攻撃時の衝撃アップ。移動速度は低下。「B」の黒壁を通過可能。</p>
              </div>
              <div className="p-3 bg-white border-2 border-[#111113]">
                <div className="font-display text-sm mb-0.5">WHITE 状態</div>
                <p>軽量化・移動とジャンプ性能上昇。空中でもう1回ジャンプ可能（計2回）。吹き飛びやすいが「W」の白ゲート・白壁を通過可能。</p>
              </div>
              <p className="text-[#52525B]">
                クールダウンは5秒。色彩率100%になっても使用でき、特に「INVERSION」や「BALANCE」で強力です。
              </p>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
