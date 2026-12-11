import {Module} from "@nestjs/common";
import {GameService} from "./game.service.js";
import {GameTimerService} from "./game-timer.service.js";
import {GameEventsService} from "./game-events.service.js";
import {GameGateway} from "./game.gateway.js";
import {GamePresenceService} from './game-presence.service.js';
import { GamePresenceLifecycleService } from './game-presence-lifecycle.service.js';
import { GameStartupRecoveryService } from './game-startup-recovery.service.js';

@Module(
{
	providers: [GameService, GameTimerService, GameEventsService , GameGateway, GamePresenceService, GamePresenceLifecycleService, GameStartupRecoveryService],
	exports: [GameService, GameEventsService, GamePresenceService, GamePresenceLifecycleService]
})

export class GameModule {}
