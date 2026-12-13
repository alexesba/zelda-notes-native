import { parent } from "longshot/worker";
import { described } from "../log.ts";
import { BuildInputs, built, delivered } from "./builder.ts";
import { asValue, type FromBuilder, type Stage, type ToBuilder } from "./messages.ts";

let inputs: BuildInputs | null = new BuildInputs();
let answered: ((reply: ToBuilder) => void) | null = null;

const post = (message: FromBuilder) => parent.post(asValue(message));

function ask(question: FromBuilder): Promise<ToBuilder> {
  return new Promise((go) => {
    answered = go;
    post(question);
  });
}

function unbuilt(): BuildInputs {
  if (!inputs)
    throw new Error("the map data builder has built already");
  return inputs;
}

function takenOnce(): BuildInputs {
  const all = unbuilt();
  inputs = null;
  return all;
}

async function building(): Promise<FromBuilder> {
  try {
    const progress = (stage: Stage, share: number) => post({ progress: [stage, share] });
    return await delivered(await built(takenOnce(), ask, progress), ask, progress);
  } catch (e) {
    return { failed: described(e) };
  }
}

parent.message.on((m) => {
  const message = m as ToBuilder;
  if ("hash" in message) {
    post({ hashed: unbuilt().hash });
  } else if ("build" in message) {
    building().then(post).catch((e) => post({ failed: described(e) }));
  } else if ("read" in message || "file" in message) {
    unbuilt().take(message);
    post({ took: true });
  } else {
    const reply = answered;
    answered = null;
    reply?.(message);
  }
});
