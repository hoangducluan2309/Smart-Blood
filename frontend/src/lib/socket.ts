import { io, type Socket } from 'socket.io-client';

import { getStoredToken } from './api';

export function createNamespaceSocket(
  namespace: '/staff' | '/donor' | '/display' | '/emergency' | '/inventory' | '/hospital',
  authExtra: Record<string, string> = {},
): Socket {
  const token = getStoredToken();
  return io(namespace, {
    transports: ['websocket', 'polling'],
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 5000,
    timeout: 20000,
    auth: {
      ...(token ? { token } : {}),
      ...authExtra,
    },
  });
}
