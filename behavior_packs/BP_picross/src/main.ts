import * as minecraft from "@minecraft/server";
import { MinecraftPicrossGame } from "./system/game";

minecraft.world.afterEvents.worldLoad.subscribe(() => {
    new MinecraftPicrossGame();
});
