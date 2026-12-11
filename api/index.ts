import dotenv from 'dotenv';
import { createApiApp } from '../apps/api/src/createApp';

dotenv.config();

const app = createApiApp();

export default app;
