// Starts the game: when a scene launches (outside the editor), the game root goes onto its Canvas.
// The scene itself stays empty apart from the Canvas and camera; everything else is built in code.
import { Canvas, director, Director } from 'cc';
import { EDITOR } from 'cc/env';
import { GameRoot } from './game/GameRoot';

if (!EDITOR) {
  director.on(Director.EVENT_AFTER_SCENE_LAUNCH, () => {
    const canvas = director.getScene()?.getComponentInChildren(Canvas);
    if (canvas && !canvas.getComponent(GameRoot)) canvas.addComponent(GameRoot);
  });
}
