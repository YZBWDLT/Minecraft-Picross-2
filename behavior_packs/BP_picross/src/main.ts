import * as minecraft from "@minecraft/server";
import * as lib from "./lib";
import { progress } from "./system/progress";
import { Menu } from "./system/menu";
import { MenuPage, Mode } from "./constants";
import { theme } from "./system/theme";

minecraft.world.afterEvents.worldLoad.subscribe(() => {
    async function loadGame() {
        // 读取当前进度
        progress.load();

        // ===== 加载常加载区域 =====
        const alreadyHasTickingarea = minecraft.world.getDynamicProperty("picross:alreadyHasTickingarea") as boolean | undefined;
        // 在实例化主菜单之前，需要尝试添加预加载的常加载区域，否则会报错
        if (!alreadyHasTickingarea) {
            minecraft.world.setDynamicProperty("picross:alreadyHasTickingarea", true);
            // 因为 2.4.0 的脚本没有常加载区域方法，先凑合着用命令 :)
            lib.DimensionUtils.getOverworld().runCommand("tickingarea add -64 0 -64 63 0 63 gameArea true");
            await minecraft.system.waitTicks(40);
        }

        // 加载主题
        await theme.loadAndSaveFigureArea();

        // 创建菜单
        const menu = new Menu();
        menu.start(MenuPage.ChooseLevel, Mode.Main, 1);
    }
    loadGame();
});
