import dotenv from 'dotenv';
import { createApiApp } from './createApp';

dotenv.config();

const app = createApiApp();

export default app;
