import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

/** How many things wait for the signed-in person, for the numbers beside the menu items. */
export class BadgesDto {
  @ApiProperty({ description: 'Unread notifications' }) notifications: number;
  @ApiProperty({ description: 'Unread conversations in the inbox' }) messages: number;
  @ApiProperty({ description: 'Followed reports that changed since the person last opened them' }) news: number;
  @ApiProperty({ description: 'Live alerts for their area they have not acknowledged' }) alerts: number;
  @ApiPropertyOptional({ description: 'Leaders: reports with their office that nobody has started on' }) awaiting?: number;
  @ApiPropertyOptional({ description: 'Leaders: requests for progress they have not answered' }) openRequests?: number;
  @ApiPropertyOptional({ description: 'Institution staff: reports handed to the institution that nobody has started on' }) assigned?: number;
  @ApiPropertyOptional({ description: 'Administrators: open critical reports' }) critical?: number;
  @ApiPropertyOptional({ description: 'Administrators: reports flagged for review' }) flagged?: number;
}

/** The figures at the top of the profile page; which ones come back depends on the role. */
export class ActivityDto {
  @ApiProperty({ description: 'Residents: reports they made. Leaders: reports in their area. Institution staff: reports of their types. Administrators: every report' })
  reports: number;
  @ApiProperty({ description: 'How many of those reports are resolved' }) resolved: number;
  @ApiPropertyOptional({ description: 'Residents: reports they confirmed' }) upvoted?: number;
  @ApiPropertyOptional({ description: 'Residents: alerts they acknowledged' }) acknowledged?: number;
  @ApiPropertyOptional({ description: 'Leaders: reports in their area handed to an institution' }) escalated?: number;
  @ApiPropertyOptional({ description: 'Leaders: alerts they sent' }) alertsSent?: number;
  @ApiPropertyOptional({ description: 'Institution staff: their team. Administrators: every account' }) members?: number;
  @ApiPropertyOptional({ description: 'Institution staff: report types their institution handles' }) categories?: number;
  @ApiPropertyOptional({ description: 'Administrators: institutions on the platform' }) institutions?: number;
  @ApiPropertyOptional({ description: 'Administrators: alerts live now' }) liveAlerts?: number;
}
