import * as minecraft from "@minecraft/server";
import * as lib from "./lib";
import { settings } from "./system/settings";
import { progress } from "./system/progress";
import { getCurrentTheme } from "./registry/theme";
import { Menu } from "./system/menu";
import { figureArea, MenuPage, Mode } from "./constants";

minecraft.world.afterEvents.worldLoad.subscribe(() => {
    async function loadGame() {
        const alreadyHasTickingarea = minecraft.world.getDynamicProperty("picross:alreadyHasTickingarea") as boolean | undefined;
        // 在实例化主菜单之前，需要尝试添加预加载的常加载区域，否则会报错
        if (!alreadyHasTickingarea) {
            minecraft.world.setDynamicProperty("picross:alreadyHasTickingarea", true);
            // 因为 2.4.0 的脚本没有常加载区域方法，先凑合着用命令 :)
            lib.DimensionUtils.getOverworld().runCommand("tickingarea add -64 0 -64 63 0 63 gameArea true");
            await minecraft.system.waitTicks(40);
        }
        const { boardCenter, structureId, structureLocation } = getCurrentTheme(settings);

        // 加载结构
        await lib.StructureUtils.placeAsync(structureId, structureLocation, {
            animationMode: minecraft.StructureAnimationMode.Layers,
            animationSeconds: 1,
        });

        // 场景已就位，把选关界面显示图案的区域缓存成临时结构，供换图案时还原场景。
        // 图案中心在面板中心向 -z 偏移 10 格，最大 20×20，所以缓存区域取这块 20×20 的范围。
        // 多等一拍：分层动画正好在动画时长的那一拍结束，避免缓存到最后一层还没落下的画面。
        await minecraft.system.waitTicks(1);
        lib.StructureUtils.add(
            figureArea,
            lib.DimensionUtils.getOverworld(),
            { x: boardCenter.x - 10, y: boardCenter.y, z: boardCenter.z - 20 },
            { x: boardCenter.x + 9, y: boardCenter.y, z: boardCenter.z - 1 },
            { includeEntities: false },
        );

        // 读回进度，必须在创建菜单之前
        progress.load();

        const menu = new Menu();
        menu.start(MenuPage.ChooseLevel, Mode.Main, 1);
    }
    loadGame();
});
