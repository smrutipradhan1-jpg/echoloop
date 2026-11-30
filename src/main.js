import '@fontsource/bungee/400.css';
import '@fontsource/rubik/400.css';
import '@fontsource/rubik/600.css';
import './style.css';
import { startGame } from './game.js';
import { monetization } from './monetization.js';

startGame(monetization);
monetization.ready.then(() => console.info('[Echoloop] store ready, demo =', monetization.demo));
