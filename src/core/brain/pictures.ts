import { join } from 'path'
import { PictureShelf } from '../images/shelf'
import { shell } from './shell'
import { getStored, pictureShelfKey } from '../settings'

/** D-120: made pictures, in Otty's own folder. */
export const pictureShelf = new PictureShelf({
  get folder() {
    return join(shell().info.folder, 'pictures')
  },
  key: () => pictureShelfKey(),
  remember: () => getStored().rememberChats
})
