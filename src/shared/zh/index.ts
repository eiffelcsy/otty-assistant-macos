import { best } from './best'
import { care } from './care'
import { connect } from './connect'
import { data } from './data'
import { day } from './day'
import { den } from './den'
import { engine } from './engine'
import { features } from './features'
import { firstrun } from './firstrun'
import { folders } from './folders'
import { hands } from './hands'
import { main } from './main'
import { make } from './make'
import { office } from './office'
import { panel } from './panel'
import { pictures } from './pictures'
import { plans } from './plans'
import { pouch } from './pouch'
import { recall } from './recall'
import { research } from './research'
import { rooms } from './rooms'
import { sandbox } from './sandbox'
import { settings } from './settings'
import { sheets } from './sheets'
import { slides } from './slides'
import { split } from './split'
import { steer } from './steer'
import { teach } from './teach'
import { tour } from './tour'
import { why } from './why'
import { writing } from './writing'

// One name for each thing (the glossary D-127 pins; `rules/words.test.ts` bans the other words):
// Otty = Otty · Home 主頁 · chat 對話 · Settings 設定 · Logbook 日誌 · Notebook 筆記簿 · note 筆記 · Calendar 日曆 · Pouch 小袋
// Plans 計劃 · Den 小窩 · goal 目標 · routine 流程 · snip 截圖 · look-up 查找 (一次查找) · looking into 正在查找 · look closer 仔細看
// connection 連接 · service 服務 · model 模型 · key 金鑰 · keep 收藏 · undo 還原 · take back 收回 · pause everything 全部暫停
// resume 繼續 · Show me 指給我看 · Guide me 一步步帶我做 · Press it for me 幫我按 · Not now 暫時不要 · Later 遲些 · Done 完成
// Cancel 取消 · Close 關閉 · Allow 允許 · What left your Mac 離開過你 Mac 的資料 · Reminders 提醒事項 · folder 資料夾
// document 文件 · slides 簡報 · sheet 試算表 · morning note 早晨便條 · Look after me 照顧我 · Ready for you 為你準備好
// highlight 反白 · tile 快捷問題 · keepsake 紀念品 · snack 小食 · Keychain 鑰匙圈 · permission 權限 · app 應用程式 (App in short labels)
// copy 拷貝 · paste 貼上
/** Every line of the app in Traditional Chinese, by its English. One file per area; `i18n.test.ts` checks them. */
export const ZH: Record<string, string> = { ...best, ...care, ...connect, ...data, ...day, ...den, ...engine, ...features, ...firstrun, ...folders, ...hands, ...main, ...make, ...office, ...panel, ...pictures, ...plans, ...pouch, ...recall, ...research, ...rooms, ...sandbox, ...settings, ...sheets, ...slides, ...split, ...steer, ...teach, ...tour, ...why, ...writing }
