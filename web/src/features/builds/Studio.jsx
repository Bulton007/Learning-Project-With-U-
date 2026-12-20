import { useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  RotateCcw,
  Save,
  Maximize2,
  Pause,
  Play,
  RefreshCw,
  Check,
  ChevronRight,
} from 'lucide-react'
import { Details, useRead, ReadState } from '../../../../shared/dashboard/reads'
import { money } from '../../../../shared/dashboard/money'
import { Tower } from '../pc-builder/Tower'
import {
  inventory,
  labels,
  check,
  lights,
  lightNames,
  suggest,
  price,
  power,
  watts,
} from '../pc-builder/parts.mjs'
import { RoomScene } from '../setup-designer/Scene'
import {
  names,
  models,
  model,
  overlaps,
  arrange,
  moveTo,
  selectModel,
  roomPrice,
  fitAll,
} from '../setup-designer/roomData.mjs'
import { fresh, restore, shoppingPlan, matchListing, storageKey } from './design.mjs'
import './studio.css'

function load() {
  try {
    return restore(localStorage.getItem(storageKey))
  } catch {
    return null
  }
}

function Lookup({ item, view, search }) {
  const read = useRead(
    'catalog?' +
      new URLSearchParams({
        search: item.name,
        category: item.category,
        inStock: true,
        sort: 'price_asc',
        limit: 48,
      }),
  )
  const listing = read.rows && matchListing(read.rows, item)
  return (
    <div className="studio-match">
      <div>
        <b>{item.name}</b>
        <small>{listing ? listing.seller : read.rows ? 'No exact match found' : 'Checking stock'}</small>
      </div>
      <ReadState read={read} noun="offers" />
      {read.rows &&
        (listing ? (
          <button className="dash-action" onClick={() => view(listing)}>
            {money(BigInt(listing.price_khr))} <ChevronRight size={14} />
          </button>
        ) : (
          <button className="dash-action" onClick={() => search(item.category)}>
            Browse alternatives
          </button>
        ))}
    </div>
  )
}

export default function Studio({ startRoom, close, view, search }) {
  const [isRoom, setRoom] = useState(startRoom)
  const [design, setDesign] = useState(() => load() || fresh())
  const [active, select] = useState(0)
  const [last, setLast] = useState(-1)
  const [expanded, expand] = useState(false)
  const [motion, animate] = useState(true)
  const [spin, setSpin] = useState(false)
  const [reset, resetView] = useState(0)
  const [replay, reassemble] = useState(0)
  const [angle, camera] = useState(0)
  const [review, show] = useState(false)
  const [message, notify] = useState('')
  const { build } = design,
    { parts, rgb } = build
  const scene = fitAll({ ...design.room, build, rgb })
  const conflict = overlaps(scene)
  const linked = scene.v[0] === 2 && !scene.disabled[0]
  const errors = isRoom && !linked ? [] : check(parts)
  const total = isRoom ? roomPrice(scene) : price(parts)
  const [x, z, turn] = scene.points[active] || []
  const labelsHere = isRoom ? names : labels
  const chosen = isRoom ? scene.v[active] : parts[active]
  const options = isRoom ? models[active] : inventory[active]
  function modify(newDesign) {
    setDesign(newDesign)
    notify('')
  }
  function update(room) {
    modify({ build, room })
  }
  function change(next) {
    modify({ ...design, build: { ...build, parts: next } })
  }
  function switchTo(room) {
    setRoom(room)
    select(0)
  }
  function choose(id) {
    if (isRoom) return update(selectModel(scene, active, id, build))
    setLast(active)
    change(parts.map((part, i) => (i === active ? id : part)))
  }
  function save() {
    try {
      localStorage.setItem(
        storageKey,
        JSON.stringify({ build, room: { v: scene.v, disabled: scene.disabled, points: scene.points } }),
      )
      notify('Saved on this device')
    } catch {
      notify('Device storage unavailable')
    }
  }
  function toggleEquipment() {
    update({ ...scene, disabled: scene.disabled.map((off, i) => (i === active ? !off : off)) })
  }
  return (
    <div className="studio">
      <div className="studio-nav">
        <button onClick={close}>
          <ArrowLeft size={17} /> Shop
        </button>
        <div className="studio-tabs">
          <button aria-pressed={!isRoom} onClick={() => switchTo(false)}>
            PC builder
          </button>
          <button aria-pressed={isRoom} onClick={() => switchTo(true)}>
            Setup designer
          </button>
        </div>
        <button onClick={save}>
          <Save size={17} />
          Save
        </button>
      </div>
      <div className="studio-layout">
        <div>
          <div className="stage">
            <div className="stage-tools">
              {isRoom ? (
                ['Orbit', 'Front', 'Top'].map((label, i) => (
                  <button
                    key={i}
                    aria-pressed={angle === i}
                    onClick={() => {
                      camera(i)
                      resetView((n) => n + 1)
                    }}
                  >
                    {label}
                  </button>
                ))
              ) : (
                <>
                  <button aria-pressed={expanded} onClick={() => expand(!expanded)}>
                    <Maximize2 size={14} />
                    Explode
                  </button>
                  <button aria-pressed={spin} disabled={!motion} onClick={() => setSpin(!spin)}>
                    Spin
                  </button>
                  <button disabled={!motion} onClick={() => reassemble((n) => n + 1)}>
                    <RefreshCw size={14} />
                    Replay
                  </button>
                </>
              )}
              <button aria-label={motion ? 'Pause effects' : 'Play effects'} onClick={() => animate(!motion)}>
                {motion ? <Pause size={15} /> : <Play size={15} />}
              </button>
              <button
                aria-label="Reset camera"
                onClick={() => {
                  resetView((n) => n + 1)
                  camera(0)
                  setSpin(false)
                }}
              >
                <RotateCcw size={15} />
              </button>
            </div>
            {isRoom ? (
              <RoomScene
                scene={scene}
                active={active}
                onMove={update}
                onSelect={select}
                view={angle}
                motion={motion}
                reset={reset}
              />
            ) : (
              <Tower
                build={build}
                motion={motion}
                expanded={expanded}
                spin={spin}
                focus={active}
                reset={reset}
                replay={replay}
              />
            )}
            <div className="stage-note">
              {isRoom
                ? 'Drag equipment to move · Drag the room to orbit'
                : 'Drag to rotate · Double-click to reset'}
            </div>
          </div>
          <div className="rgb-strip">
            <span>RGB · {lightNames[rgb]}</span>
            {lights.map((color, i) => (
              <button
                key={i}
                title={lightNames[i]}
                aria-label={'RGB ' + lightNames[i]}
                aria-pressed={rgb === i}
                style={{ background: i === 0 ? 'conic-gradient(#8d6fff,#69dfef,#f676d4,#8d6fff)' : color }}
                onClick={() => modify({ ...design, build: { ...build, rgb: i } })}
              >
                {rgb === i && <Check size={16} />}
              </button>
            ))}
          </div>
          <div role="status" className="studio-status">
            {errors.map(([a, b, text]) => (
              <p className="text-alert" key={a + '-' + b}>
                {text}
              </p>
            ))}
            {errors.length > 0 && (
              <button
                className="dash-action"
                onClick={() => {
                  change(suggest(parts, last))
                  if (isRoom) switchTo(false)
                }}
              >
                Apply compatible parts
              </button>
            )}
            {isRoom && conflict && (
              <p className="text-alert">
                {names[conflict[0]]} and {names[conflict[1]]} overlap. Drag one away.
              </p>
            )}
            {!errors.length && (!isRoom || !conflict) && (
              <b className="text-good">
                {isRoom
                  ? 'Clear layout'
                  : 'Compatible presets · ' + power(parts) + ' W estimated / ' + watts(parts) + ' W supply'}
              </b>
            )}
            <p>{message}</p>
          </div>
        </div>
        <section className="studio-controls">
          <h1>{isRoom ? 'Design your space' : 'Configure your PC'}</h1>
          <div className="slot-grid">
            {labelsHere.map((name, i) => (
              <button key={name} aria-pressed={active === i} onClick={() => select(i)}>
                <small>{name}</small>
                <strong>
                  {isRoom ? (scene.disabled[i] ? 'Hidden' : model(scene, i)[0]) : inventory[i][parts[i]][0]}
                </strong>
              </button>
            ))}
          </div>
          <div className="studio-row">
            <h2>{labelsHere[active]}</h2>
            {isRoom && active !== 4 && (
              <button className="dash-action" onClick={toggleEquipment}>
                {scene.disabled[active] ? 'Show' : 'Hide'}
              </button>
            )}
          </div>
          {options.map(([name, info, , , desc], id) => {
            const custom = isRoom && active === 0 && id === 2
            return (
              <button
                key={name}
                className="studio-option"
                aria-pressed={chosen === id && (!isRoom || !scene.disabled[active])}
                onClick={() => choose(id)}
              >
                <span>
                  <b>{name}</b>
                  <small>{isRoom ? desc : info}</small>
                </span>
                <strong>
                  {money(custom ? price(parts) : isRoom ? info : inventory[active][id][2] * 1000)}
                </strong>
              </button>
            )
          })}
          {isRoom && (
            <div className="studio-row">
              {active !== 4 && (
                <button
                  className="dash-action"
                  onClick={() => update(moveTo(scene, active, x, z, turn >= 45 ? -45 : turn + 15))}
                >
                  Rotate · {turn}°
                </button>
              )}
              <button className="dash-action" onClick={() => update(arrange(scene, true))}>
                PC left
              </button>
              <button className="dash-action" onClick={() => update(arrange(scene))}>
                PC right
              </button>
            </div>
          )}
          <div className="studio-row">
            <div>
              <small>Estimated total</small>
              <b aria-live="polite">{money(total)}</b>
            </div>
            <button className="shop-cta" onClick={() => show(true)}>
              Check store <ArrowRight size={16} />
            </button>
          </div>
          <small>
            Preset prices and dimensions are illustrative. Check the store for current offers and verify
            specifications before ordering.
          </small>
        </section>
      </div>
      {review && (
        <Details title="Store availability" close={() => show(false)}>
          <p className="mb-4 text-sm">
            In-stock listings with matching product names. Confirm the model and specifications on each
            product page.
          </p>
          {shoppingPlan(build, isRoom ? scene : null).map((item) => (
            <Lookup
              key={item.name}
              item={item}
              view={(row) => {
                show(false)
                view(row)
              }}
              search={search}
            />
          ))}
        </Details>
      )}
    </div>
  )
}
