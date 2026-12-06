import { ExecutionReservation } from '../../models/ExecutionReservation.js';
import { DurableOrderCoordinator } from './durableOrderCoordinator.js';

export const executionCoordinator = new DurableOrderCoordinator(ExecutionReservation);
