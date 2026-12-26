# Third-party notices

## Game-icons.net — combat action icons

The combat action icons below are adapted from Game-icons.net artwork by Lorc and are used under the Creative Commons Attribution 3.0 Unported license (CC BY 3.0).

- **Boot prints** → `assets/combat-actions/movement.svg`
- **Crossed swords** → `assets/combat-actions/attack.svg`
- **Palm** → `assets/combat-actions/other-actions.svg`
- **Hourglass** → `assets/combat-actions/end-round.svg`

Creator: Lorc  
Source: https://game-icons.net/  
Upstream repository: https://github.com/game-icons/icons  
License: https://creativecommons.org/licenses/by/3.0/

Changes made for Alea Crusaders: removed the upstream black background shape, changed the foreground fill to Alea's UI gold tone, and added accessibility metadata. The icon geometry itself remains the upstream Game-icons artwork.


## Game-icons.net — master weapon icons

The master weapon icon library is adapted from Game-icons.net artwork and is used under CC BY 3.0. Each local SVG also contains its upstream source and creator in SVG metadata.

| Icon key | Upstream artwork | Creator |
| --- | --- | --- |
| sword | broadsword.svg | Lorc |
| dagger | plain-dagger.svg | Lorc |
| hammer | warhammer.svg | Delapouite |
| knuckles | brass-knuckles.svg | Delapouite |
| whip | whip.svg | Lorc |
| club | wood-club.svg | Delapouite |
| axe | battle-axe.svg | Lorc |
| spear | barbed-spear.svg | Lorc |
| flail | flail.svg | Delapouite |
| pick | war-pick.svg | Delapouite |
| mace | spiked-mace.svg | Lorc |
| staff | bo.svg | Delapouite |
| spade | spade.svg | Lorc |
| halberd | halberd.svg | Lorc |
| bow | bow-arrow.svg | Delapouite |
| sling | sling.svg | Delapouite |
| blowgun | dart.svg | Delapouite |
| crossbow | crossbow.svg | Carl Olsen |
| shuriken | shuriken.svg | Lorc |
| bola | hunting-bolas.svg | Delapouite |
| lasso | lasso.svg | Delapouite |
| trident | trident.svg | Lorc |
| pitchfork | pitchfork.svg | Delapouite |
| crowbar | crowbar.svg | Delapouite |
| generic | crossed-swords.svg | Lorc |

Source: https://game-icons.net/  
Upstream repository: https://github.com/game-icons/icons  
License: https://creativecommons.org/licenses/by/3.0/

Changes made for Alea Crusaders: removed the upstream black background where present, recolored the foreground to Alea's UI gold tone, and added SVG metadata.

## PixiJS

PixiJS 8.15.0 is used for WebGL rendering in Kartakademin.

Project: https://github.com/pixijs/pixijs
License: MIT, distributed with the package.

## 3D Dice — deterministic initiative playback

`@3d-dice/dice-box-threejs` 0.0.12 renders saved initiative results. The
module and its bundled Three.js and cannon-es code are loaded only when this
animation is used. It is not the random roller for attacks and defense.

Project: https://github.com/3d-dice/dice-box-threejs
License: MIT, distributed with the package.

## 3D Dice — tärningsskålens kombinationsbyggare

The still previews in `assets/dice-picker/` render the default DiceBox meshes
and numeral atlas already used in the bowl. The lighting and framing are
adapted for small static previews. T3 shares the T6 mesh, as in the bowl.

Project: https://github.com/3d-dice/dice-box
Default theme author: Frank Ali. Copyright (c) 2021 3Ddice.
License: [MIT](https://opensource.org/license/mit), distributed with DiceBox.

### Ammo.js (Bullet Physics)

The MAX tray loads the matching ammo.wasm.js and ammo.wasm.wasm builds
from three 0.143.0 (examples/js/libs). The graphics engine remains PixiJS.
Ammo.js and Bullet are distributed under the zlib license.
https://github.com/kripken/ammo.js/blob/main/LICENSE
