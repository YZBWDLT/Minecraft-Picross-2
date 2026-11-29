import * as minecraft from "@minecraft/server";
import * as lib from "./lib";
import { settings } from "./system/settings";
import { getCurrentTheme } from "./registry/theme";
import { Menu } from "./system/level";
import { MenuPage, Mode } from "./constants";
minecraft.world.afterEvents.worldLoad.subscribe(() => {
    async function loadGame() {
        // 在实例化主菜单之前，需要尝试添加预加载的常加载区域，否则会报错
        const alreadyHasTickingarea = lib.DimensionUtils.getOverworld().runCommand("tickingarea add -64 0 -64 63 0 63 gameArea true"); // 因为2.4.0的脚本没有常加载区域方法，先凑合着用命令 :)
        if (alreadyHasTickingarea.successCount === 0)
            await minecraft.system.waitTicks(40);
        // 加载结构
        await lib.StructureUtils.placeAsync(getCurrentTheme(settings).structureId, getCurrentTheme(settings).structureLocation, {
            animationMode: minecraft.StructureAnimationMode.Layers,
            animationSeconds: 1,
        });
        const menu = new Menu();
        menu.start(MenuPage.ChooseLevel, Mode.Main, 1);
    }
    loadGame();
});
