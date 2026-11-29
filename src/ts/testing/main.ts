// Test entry point; production builds use src/ts/main.ts.
import { startApplication } from '../app/bootstrap';
import { installTestApi } from './api';

installTestApi();
startApplication();
