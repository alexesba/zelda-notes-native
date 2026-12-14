import { screen } from "longshot/ui";

const size = { width: 1920, height: 1080 };
export const hudSize: Readonly<typeof size> = size;

export function fitScreen() {
  const sc = screen();
  if (!sc)
    return;
  size.width = sc.width / sc.scale;
  size.height = sc.height / sc.scale;
}
