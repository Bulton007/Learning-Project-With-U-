import lilac from '../../../../shared/catalog/media/orbit-lilac.webp'
import carbon from '../../../../shared/catalog/media/orbit-carbon.webp'
import peach from '../../../../shared/catalog/media/orbit-peach.webp'
import laptop from '../../../../shared/catalog/media/lap.webp'
import desktop from '../../../../shared/catalog/media/tower.webp'
import gpu from '../../../../shared/catalog/media/gpu.webp'
import ram from '../../../../shared/catalog/media/ram.webp'
import mouse from '../../../../shared/catalog/media/mouse.webp'
import headset from '../../../../shared/catalog/media/headset.webp'
import room from '../../../../shared/catalog/media/room.webp'

export const keyboardStyles = [
  { name: 'Lilac frost', color: '#bca5ff', image: lilac },
  { name: 'Carbon lime', color: '#383e4e', image: carbon },
  { name: 'Peach cream', color: '#ffaf91', image: peach },
]

export const fallbackImages = { laptop, desktop, gpu, ram, mouse, headset, component: gpu, accessory: headset, furniture: room }
