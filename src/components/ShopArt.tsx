import { asset } from '../lib/api'
import type { ShopItemId } from '../lib/shop'
import { Icon } from './Icons'
import '../styles/shop-items.css'

export function ShopArt({ item }: { item: ShopItemId }) {
  if (item === 'mogyoro') return (
    <img className="shop-mascot" src={asset('mogyoro.webp')} alt="" width="440" height="440" draggable={false} />
  )
  return (
    <span className={'shop-object ' + item} aria-hidden="true">
      {item === 'volley-ball' ? <span className="ball-seams" /> :
        item === 'star-lamp' ? <Icon name="spark" /> : <Icon name="trophy" />}
    </span>
  )
}
