import { Icon, Image, styles, type StyleRef, type UiElement } from "longshot/ui";
import { isKind, KINDS, LOOKS } from "./data.ts";

export type Picture = { pic?: string; icon?: "heart"; img?: string };

const HEART_TINT = "#ff6060";
const GAME_PICTURE_FILL = 0.85;
const scaledUp = (fill: number) => ({ scale: Math.max(1, GAME_PICTURE_FILL / fill) });
const ownScale = styles(Object.fromEntries(Object.values(LOOKS.kinds).flatMap((look) =>
  ("file" in look.icon && look.fill ? [[look.icon.file, scaledUp(look.fill)]] : []))));

export function ownKindPicture(kind: string): Picture | null {
  if (!isKind(kind))
    return null;
  const pic = KINDS[kind].pic, icon = LOOKS.kinds[kind]?.icon;
  return pic ? { pic } : icon && "file" in icon ? { img: icon.file } : null;
}

export function pictureOf(p: Picture, style: StyleRef): UiElement | null {
  return p.pic ? <Icon item={p.pic} style={style} />
    : p.img ? <Image src={p.img} fit="contain" style={[style, ownScale[p.img]]} />
    : p.icon ? <Icon name={p.icon} style={style} tint={HEART_TINT} /> : null;
}
