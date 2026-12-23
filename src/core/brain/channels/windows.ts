import { chat } from '../brain'
import { handle } from '../channels'

export function registerWindows(): void {
  // D-120: a page may name a picture from another answer, so an unknown answer id finds it anywhere in the chat.
  handle('pictures:get', (_e, answerId: string, pictureId: string) => chat.pictureAt(answerId, pictureId) ?? chat.pictureAnywhere(pictureId))
}
