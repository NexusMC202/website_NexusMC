"use client";
import {useI18n} from '../i18n/provider';


export type GradientStopValue = { color: string; enabled: boolean };
export type GradientDirection = "LEFT_TO_RIGHT" | "RIGHT_TO_LEFT";
const validHex = (value: string) => /^#[0-9A-F]{6}$/i.test(value);

export function SegmentedControl<T extends string>({ label, value, options, onChange }: {
  label: string; value: T; options: { value: T; label: string }[]; onChange: (value: T) => void;
}) {
 const {t} = useI18n();

  return <div className="studio-segmented" role="group" aria-label={t(label)}>{options.map(option => <button
    type="button" key={option.value} className={value === option.value ? "is-active" : ""}
    aria-pressed={value === option.value} onClick={() => onChange(option.value)}
  >{option.label}</button>)}</div>;
}

export function ColorField({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
 const {t} = useI18n();

  const pickerValue = validHex(value) ? value : "#FFFFFF";
  return <label className="studio-color-field"><span>{t(label)}</span><span className="studio-color-control">
    <input className="studio-color-picker" type="color" value={pickerValue} onChange={event => onChange(event.target.value.toUpperCase())} aria-label={t("{label}: палитра",{label:t(label)})} />
    <input className="studio-hex-input" value={value} maxLength={7} spellCheck={false} aria-invalid={!validHex(value)} onChange={event => onChange(event.target.value.toUpperCase())} />
    <i style={{ background: pickerValue }} aria-hidden="true" />
  </span></label>;
}

export function GradientEditor({ stops, direction, onStopsChange, onDirectionChange, maxStops = 5 }: {
  stops: GradientStopValue[]; direction: GradientDirection; onStopsChange: (stops: GradientStopValue[]) => void;
  onDirectionChange: (direction: GradientDirection) => void; maxStops?: number;
}) {
 const {t} = useI18n();

  const active = stops.filter(stop => stop.enabled);
  const css = `linear-gradient(${direction === "RIGHT_TO_LEFT" ? "270deg" : "90deg"},${active.map(stop => stop.color).join(",")})`;
  const update = (index: number, color: string) => onStopsChange(stops.map((stop, current) => current === index ? { ...stop, color } : stop));
  const remove = (index: number) => onStopsChange(stops.map((stop, current) => current === index ? { ...stop, enabled: false } : stop));
  const add = () => {
    const disabled = stops.findIndex(stop => !stop.enabled);
    if (disabled >= 0) onStopsChange(stops.map((stop, index) => index === disabled ? { ...stop, enabled: true } : stop));
    else if (stops.length < maxStops) onStopsChange([...stops, { color: "#55DCA1", enabled: true }]);
  };
  return <div className="studio-gradient-editor">
    <div className="studio-gradient-head"><div><b>{t("Градиент")}</b><span>{active.length}  {t("цвета")}</span></div><button type="button" className="studio-button studio-button-ghost" onClick={() => onDirectionChange(direction === "LEFT_TO_RIGHT" ? "RIGHT_TO_LEFT" : "LEFT_TO_RIGHT")}>{direction === "LEFT_TO_RIGHT" ? t("Слева направо →") : t("← Справа налево")}</button></div>
    <div className="studio-gradient-track" style={{ background: css }} aria-label={t("Предпросмотр градиента")}>{active.map((stop, index) => <span key={`${stop.color}-${index}`} style={{ left: `${active.length === 1 ? 50 : index / (active.length - 1) * 100}%`, background: stop.color }} />)}</div>
    <div className="studio-gradient-stops">{stops.map((stop, index) => stop.enabled && <div className="studio-gradient-stop" key={index}>
      <input type="color" value={validHex(stop.color) ? stop.color : "#FFFFFF"} onChange={event => update(index, event.target.value.toUpperCase())} aria-label={t("Цвет {number}",{number:index+1})} />
      <input value={stop.color} maxLength={7} spellCheck={false} aria-label={t("HEX цвета {number}",{number:index+1})} onChange={event => update(index, event.target.value.toUpperCase())} />
      <button type="button" disabled={active.length <= 2} onClick={() => remove(index)} aria-label={t("Удалить цвет {number}",{number:index+1})}>×</button>
    </div>)}</div>
    <button type="button" className="studio-add-color" disabled={active.length >= maxStops} onClick={add}>{t("+ Добавить цвет")}</button>
  </div>;
}
