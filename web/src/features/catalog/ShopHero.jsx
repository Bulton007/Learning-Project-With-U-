import { useState } from 'react'
import { ArrowDownRight, Box, PanelsTopLeft } from 'lucide-react'
import { keyboardStyles } from './media'

export default function ShopHero({ explore, design }) {
  const [selected, setSelected] = useState(0)
  const style = keyboardStyles[selected]
  return <section className="shop-hero" style={{ '--hero-glow': style.color }}>
    <div className="hero-copy">
      <h1>Build your<br/><em>perfect setup.</em></h1>
      <div className="studio-launch">
        <button className="shop-cta" onClick={explore}>Explore products <ArrowDownRight size={17}/></button>
        <button className="shop-cta" onClick={() => design('pc')}><Box size={16}/>3D PC builder</button>
        <button className="shop-cta" onClick={() => design('room')}><PanelsTopLeft size={16}/>Setup designer</button>
      </div>
    </div>
    <div className="hero-keyboard">
      <img key={style.name} src={style.image} alt={'Orbit 75 keyboard concept in ' + style.name} fetchPriority="high"/>
      <div className="keyboard-controls">
        <div className="keyboard-swatches" role="group" aria-label="Keyboard color">
          {keyboardStyles.map((tone, i) => <button key={tone.name} type="button" title={tone.name}
            aria-label={tone.name} aria-pressed={selected === i} style={{ '--swatch': tone.color }}
            onClick={() => setSelected(i)}/>)}
        </div>
        <span>Orbit 75 · {style.name}</span>
      </div>
    </div>
  </section>
}
