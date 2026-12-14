import { parent } from "longshot/worker";
import { described } from "../log.ts";
import { BuildInputs, built, delivered } from "./builder.ts";
import { asValue, type FromBuilder, type Stage, type ToBuilder } from "./messages.ts";

const inputs = new BuildInputs();
let answered: ((reply: ToBuilder) => void) | null = null;
let building = false;

const post = (message: FromBuilder) => parent.post(asValue(message));

function ask(question: FromBuilder): Promise<ToBuilder> {
  return new Promise((go) => {
    answered = go;
    post(question);
  });
}

async function build(): Promise<FromBuilder> {
  try {
    const progress = (stage: Stage, share: number) => post({ progress: [stage, share] });
    return await delivered(await built(inputs, ask, progress), ask, progress);
  } catch (e) {
    return { failed: described(e) };
  }
}

parent.message.on((m) => {
  const message = m as ToBuilder;
  if ("build" in message) {
    if (building)
      throw new Error("the map data builder was asked to build twice");
    building = true;
    build().then(post).catch((e) => post({ failed: described(e) }));
  } else if ("file" in message) {
    inputs.take(message);
    post({ took: true });
  } else if ("filesSent" in message) {
    inputs.filesSent();
  } else {
    const reply = answered;
    answered = null;
    reply?.(message);
  }
});
