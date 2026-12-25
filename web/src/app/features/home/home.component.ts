import { Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthSignalStore } from '../../core/auth-signal.store';
import { HierarchySignalStore } from '../../core/hierarchy-signal.store';
import { CardComponent, CardContentComponent } from '../../shared/ui/card.component';
import { NgIconComponent, provideIcons } from '@ng-icons/core';
import { 
  lucideLayoutDashboard, lucideFolderKanban, lucideCheckSquare,
  lucideTicket, lucideMessageSquare, lucideCalendar, lucideChartBar,
  lucideUsers, lucideWebhook, lucideFileText, lucideClock, lucideStar
} from '@ng-icons/lucide';
import { RecentViewsService } from '../../core/recent-views.service';
import { MiniCalendarComponent, CalendarEvent } from '../../shared/ui/mini-calendar.component';
import { MyWorkComponent } from './my-work.component';

@Component({
  selector: 'app-home',
  standalone: true,
  imports: [
    CardComponent, CardContentComponent,
    NgIconComponent, RouterLink,
    MiniCalendarComponent, MyWorkComponent
  ],
  viewProviders: [provideIcons({
    lucideLayoutDashboard, lucideFolderKanban, lucideCheckSquare,
    lucideTicket, lucideMessageSquare, lucideCalendar, lucideChartBar,
    lucideUsers, lucideWebhook, lucideFileText, lucideClock, lucideStar
  })],
  templateUrl: './home.component.html',
})
export class HomeComponent {
  readonly authStore = inject(AuthSignalStore);
  readonly hierarchyStore = inject(HierarchySignalStore);
  readonly recentViewsStore = inject(RecentViewsService);

  readonly firstName = computed(() => this.authStore.userInfo()?.name?.split(' ')[0] || $localize`Usuario`);

  showAllRecents = false;
  myEvents: CalendarEvent[] = [];

  toggleRecents() {
    this.showAllRecents = !this.showAllRecents;
  }
}
