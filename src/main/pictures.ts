import { app } from 'electron'
import { join } from 'path'
import { PictureShelf } from '../core/images/shelf'
import { getStored, pictureShelfKey } from '../core/settings'

/** D-120: made pictures, in Otty's own folder. */
export const pictureShelf = new PictureShelf({
  get folder() {
    return join(app.getPath('userData'), 'pictures')
  },
  key: () => pictureShelfKey(),
  remember: () => getStored().rememberChats
})
