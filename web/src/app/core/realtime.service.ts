import { Injectable, inject } from '@angular/core';
import * as signalR from '@microsoft/signalr';
import { Subject } from 'rxjs';
import { AuthSignalStore } from './auth-signal.store';
import { currentLanguage } from './language';
import type { NotificationDto } from '../state/notifications/notifications.state';

/** Los avisos llegan con la misma forma que en la lista: ver `fromApi`. */
export type RealtimeNotification = NotificationDto;

@Injectable({ providedIn: 'root' })
export class RealtimeService {
  private hub: signalR.HubConnection | null = null;
  private readonly authStore = inject(AuthSignalStore);

  readonly notification$ = new Subject<RealtimeNotification>();
  readonly taskMoved$ = new Subject<{ taskId: string; status: string }>();
  readonly chatMessage$ = new Subject<any>();
  readonly ticketMoved$ = new Subject<{ ticketId: string; status: string }>();
  private chatHub: signalR.HubConnection | null = null;
  private ticketsHub: signalR.HubConnection | null = null;
  private boardHub: signalR.HubConnection | null = null;

  connect(): void {
    if (this.hub?.state === signalR.HubConnectionState.Connected) return;

    this.hub = new signalR.HubConnectionBuilder()
      .withUrl(`http://localhost:8080/hubs/notifications?language=${currentLanguage()}`, {
        accessTokenFactory: () => this.authStore.getAccessToken() ?? '',
      })
      .withAutomaticReconnect()
      .build();

    this.hub.on('notification_received', (n: RealtimeNotification) => this.notification$.next(n));

    this.hub.start().catch(err => console.warn('SignalR connection failed:', err));
  }

  /**
   * Las tareas que se mueven en la organización, para el tablero sea cual sea su ámbito —mías, de
   * un proyecto, de un equipo, de todos—. La pantalla sólo actualiza las tarjetas que tiene
   * delante. Se llamaba `connectBoard(projectId)` y ninguna pantalla la usaba, así que una tarea
   * movida por otra persona no se veía hasta recargar.
   */
  connectTasks(): void {
    if (this.boardHub?.state === signalR.HubConnectionState.Connected) return;

    this.boardHub = new signalR.HubConnectionBuilder()
      .withUrl('http://localhost:8080/hubs/board', {
        accessTokenFactory: () => this.authStore.getAccessToken() ?? '',
      })
      .withAutomaticReconnect()
      .build();

    this.boardHub.on('task_moved', (task: any) => this.taskMoved$.next(task));
    // Al reconectar, la conexión es nueva y no está en ningún grupo: hay que volver a unirse.
    this.boardHub.onreconnected(() => this.boardHub?.invoke('JoinTasks'));
    this.boardHub.start()
      .then(() => this.boardHub?.invoke('JoinTasks'))
      .catch(err => console.warn('Board hub failed:', err));
  }

  /** El tablero de tickets de la organización. El servidor elige el grupo por el token. */
  connectTickets(): void {
    if (this.ticketsHub?.state === signalR.HubConnectionState.Connected) return;

    this.ticketsHub = new signalR.HubConnectionBuilder()
      .withUrl('http://localhost:8080/hubs/tickets', {
        accessTokenFactory: () => this.authStore.getAccessToken() ?? '',
      })
      .withAutomaticReconnect()
      .build();

    this.ticketsHub.on('ticket_moved', (ticket: any) => this.ticketMoved$.next(ticket));
    this.ticketsHub.onreconnected(() => this.ticketsHub?.invoke('JoinTickets'));
    this.ticketsHub.start()
      .then(() => this.ticketsHub?.invoke('JoinTickets'))
      .catch(err => console.warn('Tickets hub failed:', err));
  }

  connectChat(): void {
    if (this.chatHub?.state === signalR.HubConnectionState.Connected) return;
    this.chatHub = new signalR.HubConnectionBuilder()
      .withUrl('http://localhost:8080/hubs/chat', {
        accessTokenFactory: () => this.authStore.getAccessToken() ?? '',
      })
      .withAutomaticReconnect()
      .build();
    this.chatHub.on('message_received', (msg: any) => this.chatMessage$.next(msg));
    this.chatHub.start().catch(err => console.warn('Chat hub failed:', err));
  }

  joinChannel(channelId: string): void {
    // Sin unirse al canal no llegan sus mensajes en vivo: que quede al menos en la consola.
    this.chatHub?.invoke('JoinChannel', channelId).catch(err => console.warn('JoinChannel failed:', err));
  }

  disconnect(): void {
    this.hub?.stop();
    this.chatHub?.stop();
    this.ticketsHub?.stop();
    this.boardHub?.stop();
  }
}
