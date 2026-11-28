import { useEffect, useRef } from 'react';
import { io, type Socket } from 'socket.io-client';
import type { AppNotification } from '../../packages/types/index';

export function useWorkspaceSocket(
  workspaceId: string | null | undefined,
  onNotification?: (n: AppNotification) => void
) {
  const callbackRef = useRef(onNotification);
  callbackRef.current = onNotification;

  useEffect(() => {
    if (!workspaceId) return;
    const socket: Socket = io('/', {
      path: '/socket.io',
      transports: ['websocket', 'polling'],
      withCredentials: true,
    });

    socket.on('connect', () => {
      socket.emit('join-workspace', workspaceId);
    });

    socket.on('workspace:notification', (payload: AppNotification) => {
      callbackRef.current?.(payload);
    });

    return () => {
      socket.disconnect();
    };
  }, [workspaceId]);
}
