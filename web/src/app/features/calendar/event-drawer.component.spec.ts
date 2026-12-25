import { ComponentFixture, TestBed } from '@angular/core/testing';

import { CalendarEvent, CalendarService } from './calendar.service';
import { EventDrawerComponent } from './event-drawer.component';

/** Un evento sólo lo cambia quien lo organiza o quien administra; los demás lo miran. */
describe('EventDrawerComponent', () => {
  let fixture: ComponentFixture<EventDrawerComponent>;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [EventDrawerComponent],
      providers: [{ provide: CalendarService, useValue: jasmine.createSpyObj('CalendarService', ['create', 'update']) }],
    });
    fixture = TestBed.createComponent(EventDrawerComponent);
    fixture.componentRef.setInput('isOpen', true);
    fixture.componentRef.setInput('calendarEvent', {
      id: 'e1', organizerId: 'u1', title: 'Festivo', description: null, type: 'Holiday',
      startTime: '2026-12-28T10:00:00Z', endTime: '2026-12-28T11:00:00Z',
    } as CalendarEvent);
  });

  const saveButtons = () => ([...fixture.nativeElement.querySelectorAll('button')] as HTMLButtonElement[])
    .filter(b => /Guardar|Save/.test(b.textContent ?? ''));
  const title = () => fixture.nativeElement.querySelector('#titulo') as HTMLInputElement;

  it('turns every field off and offers no save when it is only to look at', () => {
    fixture.componentRef.setInput('readOnly', true);
    fixture.detectChanges();

    expect(title().matches(':disabled')).toBeTrue();
    expect(saveButtons().length).toBe(0);
  });

  it('is editable for whoever can manage the event', () => {
    fixture.detectChanges();

    expect(title().matches(':disabled')).toBeFalse();
    expect(saveButtons().length).toBe(1);
  });
});
