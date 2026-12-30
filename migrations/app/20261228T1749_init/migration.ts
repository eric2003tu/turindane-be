#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/54fd60585ca19dfe9da50ec49229719f3f0d3a3f234f76ca56dfaab515ad7387/contract';
import endContract from '../../snapshots/54fd60585ca19dfe9da50ec49229719f3f0d3a3f234f76ca56dfaab515ad7387/contract.json' with { type: 'json' };
import {
  Migration,
  MigrationCLI,
  checkExpression,
  col,
  fn,
  lit,
  primaryKey,
  sql,
} from '@prisma/orm-postgres/migration';

export default class M extends Migration<never, End> {
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.createSchema({ schema: 'public' }),
      this.createTable({
        schema: 'public',
        table: 'Alert',
        columns: [
          col('active', 'bool', { notNull: true, codecRef: { codecId: 'pg/bool@1' } }),
          col('area', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('cover', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('createdAt', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('createdById', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('expiresAt', 'timestamptz(3)', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('guidance', 'text[]', {
            notNull: true,
            codecRef: { codecId: 'pg/text@1', many: true },
          }),
          col('id', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('message', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('pinned', 'bool', {
            notNull: true,
            default: lit(false),
            codecRef: { codecId: 'pg/bool@1' },
          }),
          col('severity', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('title', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('updatedAt', 'timestamptz(3)', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'Alert_guidance_elem_not_null_b6ef5f32',
            sql`array_position("guidance", NULL) IS NULL`,
          ),
          checkExpression(
            'Alert_severity_check_857bae2e',
            sql`"severity" IN ('info', 'warning', 'critical')`,
          ),
        ],
      }),
      this.createTable({
        schema: 'public',
        table: 'AlertAcknowledgment',
        columns: [
          col('alertId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('at', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('userId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [primaryKey(['alertId', 'userId'])],
      }),
      this.createTable({
        schema: 'public',
        table: 'AuditEntry',
        columns: [
          col('action', 'json', { notNull: true, codecRef: { codecId: 'pg/json@1' } }),
          col('actorId', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('area', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('at', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('detail', 'json', { codecRef: { codecId: 'pg/json@1' } }),
          col('href', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('id', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('target', 'json', { codecRef: { codecId: 'pg/json@1' } }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'AuditEntry_area_check_1105e341',
            sql`"area" IN ('auth', 'reports', 'people', 'alerts', 'settings', 'moderation', 'messages', 'feedback')`,
          ),
        ],
      }),
      this.createTable({
        schema: 'public',
        table: 'Feedback',
        columns: [
          col('at', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('comment', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('fixed', 'bool', { codecRef: { codecId: 'pg/bool@1' } }),
          col('id', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('rating', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('reopened', 'bool', {
            notNull: true,
            default: lit(false),
            codecRef: { codecId: 'pg/bool@1' },
          }),
          col('reportId', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('topic', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('userId', 'text', { codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'Feedback_topic_check_34f09512',
            sql`"topic" IN ('idea', 'problem', 'praise')`,
          ),
          checkExpression('feedback_rating_range_63f6196d', sql`"rating" BETWEEN 1 AND 5`),
        ],
      }),
      this.createTable({
        schema: 'public',
        table: 'Institution',
        columns: [
          col('address', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('cover', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('coverage', 'text[]', {
            notNull: true,
            codecRef: { codecId: 'pg/text@1', many: true },
          }),
          col('createdAt', 'timestamptz(3)', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('description', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('email', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('id', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('leaderId', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('logo', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('name', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('phone', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('shortName', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('updatedAt', 'timestamptz(3)', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'Institution_coverage_elem_not_null_d6701095',
            sql`array_position("coverage", NULL) IS NULL`,
          ),
        ],
      }),
      this.createTable({
        schema: 'public',
        table: 'InstitutionCategory',
        columns: [
          col('category', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('institutionId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [
          primaryKey(['category']),
          checkExpression(
            'InstitutionCategory_category_check_23aa1302',
            sql`"category" IN ('theft', 'burglary', 'assault', 'vandalism', 'suspicious', 'traffic', 'road', 'lighting', 'water', 'fire', 'medical', 'security', 'disaster', 'noise', 'other')`,
          ),
        ],
      }),
      this.createTable({
        schema: 'public',
        table: 'Media',
        columns: [
          col('byId', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('createdAt', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('data', 'bytea', { notNull: true, codecRef: { codecId: 'pg/bytea@1' } }),
          col('id', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('mime', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('size', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.createTable({
        schema: 'public',
        table: 'Message',
        columns: [
          col('body', 'json', { notNull: true, codecRef: { codecId: 'pg/json@1' } }),
          col('createdAt', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('followUpBatch', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('followUpInstitutionId', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('followUpLevel', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('fromId', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('id', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('lastActivityAt', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('read', 'bool', {
            notNull: true,
            default: lit(false),
            codecRef: { codecId: 'pg/bool@1' },
          }),
          col('reportId', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('subject', 'json', { notNull: true, codecRef: { codecId: 'pg/json@1' } }),
          col('toInstitutionId', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('toUserId', 'text', { codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'Message_followUpLevel_check_820c3027',
            sql`"followUpLevel" IN ('cell', 'sector', 'district', 'province', 'country')`,
          ),
          checkExpression(
            'message_one_recipient_d03e83cc',
            sql`("toUserId" IS NULL) <> ("toInstitutionId" IS NULL)`,
          ),
        ],
      }),
      this.createTable({
        schema: 'public',
        table: 'MessageReply',
        columns: [
          col('body', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('createdAt', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('fromId', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('id', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('messageId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.createTable({
        schema: 'public',
        table: 'ModAction',
        columns: [
          col('action', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('at', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('byId', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('id', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('reason', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('targetHref', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('targetLabel', 'json', { notNull: true, codecRef: { codecId: 'pg/json@1' } }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'ModAction_action_check_9e5e7d12',
            sql`"action" IN ('flag_cleared', 'unpublished', 'suspended', 'reinstated', 'warned', 'comment_removed', 'report_deleted', 'photo_removed')`,
          ),
        ],
      }),
      this.createTable({
        schema: 'public',
        table: 'Notification',
        columns: [
          col('body', 'json', { notNull: true, codecRef: { codecId: 'pg/json@1' } }),
          col('createdAt', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('href', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('id', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('kind', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('read', 'bool', {
            notNull: true,
            default: lit(false),
            codecRef: { codecId: 'pg/bool@1' },
          }),
          col('title', 'json', { notNull: true, codecRef: { codecId: 'pg/json@1' } }),
          col('userId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'Notification_kind_check_5d76ff6c',
            sql`"kind" IN ('report', 'comment', 'alert', 'message', 'moderation', 'system')`,
          ),
        ],
      }),
      this.createTable({
        schema: 'public',
        table: 'PasswordReset',
        columns: [
          col('createdAt', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('expiresAt', 'timestamptz(3)', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('id', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('usedAt', 'timestamptz(3)', {
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('userId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.createTable({
        schema: 'public',
        table: 'RefreshToken',
        columns: [
          col('claims', 'json', { codecRef: { codecId: 'pg/json@1' } }),
          col('createdAt', 'timestamptz(3)', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('expiresAt', 'timestamptz(3)', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('familyExpiresAt', 'timestamptz(3)', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('familyId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('id', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('usedAt', 'timestamptz(3)', {
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('userId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.createTable({
        schema: 'public',
        table: 'Report',
        columns: [
          col('address', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('anonymous', 'bool', { notNull: true, codecRef: { codecId: 'pg/bool@1' } }),
          col('assigneeId', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('authorId', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('category', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('cell', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('closedReason', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('createdAt', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('description', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('district', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('firstResponseAt', 'timestamptz(3)', {
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('flagReason', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('flaggedAt', 'timestamptz(3)', {
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('flaggedById', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('hidden', 'bool', {
            notNull: true,
            default: lit(false),
            codecRef: { codecId: 'pg/bool@1' },
          }),
          col('id', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('institutionId', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('leaderId', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('level', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('number', 'SERIAL', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('occurredAt', 'timestamptz(3)', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('pinX', 'float8', { notNull: true, codecRef: { codecId: 'pg/float8@1' } }),
          col('pinY', 'float8', { notNull: true, codecRef: { codecId: 'pg/float8@1' } }),
          col('priority', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('province', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('resolvedAt', 'timestamptz(3)', {
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('sector', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('status', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('title', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('umugandaAt', 'timestamptz(3)', {
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('umugandaById', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('umugandaDate', 'date', { codecRef: { codecId: 'pg/date-string@1' } }),
          col('umugandaDoneAt', 'timestamptz(3)', {
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('umugandaDoneById', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('umugandaDoneNote', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('umugandaNote', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('updatedAt', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('views', 'int4', {
            notNull: true,
            default: lit(0),
            codecRef: { codecId: 'pg/int4@1' },
          }),
          col('village', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'Report_category_check_23aa1302',
            sql`"category" IN ('theft', 'burglary', 'assault', 'vandalism', 'suspicious', 'traffic', 'road', 'lighting', 'water', 'fire', 'medical', 'security', 'disaster', 'noise', 'other')`,
          ),
          checkExpression(
            'Report_level_check_33f26dc4',
            sql`"level" IN ('cell', 'sector', 'district', 'province', 'country')`,
          ),
          checkExpression(
            'Report_priority_check_c11e890d',
            sql`"priority" IN ('low', 'medium', 'high', 'critical')`,
          ),
          checkExpression(
            'Report_status_check_6cd97846',
            sql`"status" IN ('received', 'in_progress', 'resolved', 'closed')`,
          ),
        ],
      }),
      this.createTable({
        schema: 'public',
        table: 'ReportComment',
        columns: [
          col('authorId', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('body', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('createdAt', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('id', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('official', 'bool', { notNull: true, codecRef: { codecId: 'pg/bool@1' } }),
          col('reportId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.createTable({
        schema: 'public',
        table: 'ReportEvent',
        columns: [
          col('at', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('byId', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('id', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('kind', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('label', 'json', { notNull: true, codecRef: { codecId: 'pg/json@1' } }),
          col('note', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('reportId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'ReportEvent_kind_check_e5609ef8',
            sql`"kind" IN ('created', 'status', 'assigned', 'escalated', 'note', 'priority', 'photos', 'followup', 'umuganda', 'feedback')`,
          ),
        ],
      }),
      this.createTable({
        schema: 'public',
        table: 'ReportFollower',
        columns: [
          col('createdAt', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('reportId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('seenAt', 'timestamptz(3)', {
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('userId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [primaryKey(['reportId', 'userId'])],
      }),
      this.createTable({
        schema: 'public',
        table: 'ReportPhoto',
        columns: [
          col('at', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('byId', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('id', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('reportId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('src', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('stage', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'ReportPhoto_stage_check_17db25b9',
            sql`"stage" IN ('report', 'update', 'after')`,
          ),
        ],
      }),
      this.createTable({
        schema: 'public',
        table: 'ReportUpvote',
        columns: [
          col('createdAt', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('reportId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('userId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [primaryKey(['reportId', 'userId'])],
      }),
      this.createTable({
        schema: 'public',
        table: 'RevokedTokenFamily',
        columns: [
          col('expiresAt', 'timestamptz(3)', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('familyId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('revokedAt', 'timestamptz(3)', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
        ],
        constraints: [primaryKey(['familyId'])],
      }),
      this.createTable({
        schema: 'public',
        table: 'Settings',
        columns: [
          col('allowAnonymous', 'bool', { notNull: true, codecRef: { codecId: 'pg/bool@1' } }),
          col('autoRouteToInstitutions', 'bool', {
            notNull: true,
            codecRef: { codecId: 'pg/bool@1' },
          }),
          col('disabledCategories', 'text[]', {
            notNull: true,
            codecRef: { codecId: 'pg/text@1', many: true },
          }),
          col('emailDigest', 'bool', { notNull: true, codecRef: { codecId: 'pg/bool@1' } }),
          col('id', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('requirePhoto', 'bool', { notNull: true, codecRef: { codecId: 'pg/bool@1' } }),
          col('resolveDays', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('responseHours', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('smsAlerts', 'bool', { notNull: true, codecRef: { codecId: 'pg/bool@1' } }),
          col('updatedAt', 'timestamptz(3)', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'Settings_disabledCategories_check_a7c65039',
            sql`array_remove("disabledCategories", NULL) <@ '{"theft","burglary","assault","vandalism","suspicious","traffic","road","lighting","water","fire","medical","security","disaster","noise","other"}'`,
          ),
          checkExpression(
            'Settings_disabledCategories_elem_not_null_e604912b',
            sql`array_position("disabledCategories", NULL) IS NULL`,
          ),
          checkExpression('settings_single_row_7a17f7bc', sql`"id" = 'platform'`),
          checkExpression(
            'settings_targets_positive_8022c35d',
            sql`"responseHours" > 0 AND "resolveDays" > 0`,
          ),
        ],
      }),
      this.createTable({
        schema: 'public',
        table: 'User',
        columns: [
          col('bio', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('cell', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('district', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('email', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('id', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('institutionId', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('joinedAt', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('leaderLevel', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('name', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('passwordHash', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('phone', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('prefAreaAlerts', 'bool', {
            notNull: true,
            default: lit(true),
            codecRef: { codecId: 'pg/bool@1' },
          }),
          col('prefComments', 'bool', {
            notNull: true,
            default: lit(true),
            codecRef: { codecId: 'pg/bool@1' },
          }),
          col('prefReportUpdates', 'bool', {
            notNull: true,
            default: lit(true),
            codecRef: { codecId: 'pg/bool@1' },
          }),
          col('prefSms', 'bool', {
            notNull: true,
            default: lit(false),
            codecRef: { codecId: 'pg/bool@1' },
          }),
          col('prefWeeklyDigest', 'bool', {
            notNull: true,
            default: lit(true),
            codecRef: { codecId: 'pg/bool@1' },
          }),
          col('province', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('role', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('sector', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('status', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('title', 'json', { codecRef: { codecId: 'pg/json@1' } }),
          col('updatedAt', 'timestamptz(3)', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('village', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'User_leaderLevel_check_4fc10f58',
            sql`"leaderLevel" IN ('cell', 'sector', 'district', 'province', 'country')`,
          ),
          checkExpression(
            'User_role_check_b5656154',
            sql`"role" IN ('resident', 'leader', 'institution', 'admin')`,
          ),
          checkExpression('User_status_check_697c26d8', sql`"status" IN ('active', 'suspended')`),
        ],
      }),
      this.addUnique({
        schema: 'public',
        table: 'Feedback',
        constraint: 'Feedback_reportId_userId_key',
        columns: ['reportId', 'userId'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'Institution',
        constraint: 'Institution_leaderId_key',
        columns: ['leaderId'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'Report',
        constraint: 'Report_number_key',
        columns: ['number'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'User',
        constraint: 'User_email_key',
        columns: ['email'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'Alert',
        index: 'Alert_active_expiresAt_idx_8b2f018a',
        columns: ['active', 'expiresAt'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'Alert',
        index: 'Alert_createdById_idx_8bf640ed',
        columns: ['createdById'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'AlertAcknowledgment',
        index: 'AlertAcknowledgment_alertId_idx_7e6f67f2',
        columns: ['alertId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'AlertAcknowledgment',
        index: 'AlertAcknowledgment_userId_idx_a489d58a',
        columns: ['userId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'AuditEntry',
        index: 'AuditEntry_actorId_idx_a58f6b4b',
        columns: ['actorId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'AuditEntry',
        index: 'AuditEntry_area_at_idx_033de7b1',
        columns: ['area', { name: 'at', direction: 'desc' }],
      }),
      this.createIndex({
        schema: 'public',
        table: 'AuditEntry',
        index: 'AuditEntry_at_idx_c315d7f0',
        columns: [{ name: 'at', direction: 'desc' }],
      }),
      this.createIndex({
        schema: 'public',
        table: 'Feedback',
        index: 'Feedback_at_idx_c315d7f0',
        columns: [{ name: 'at', direction: 'desc' }],
      }),
      this.createIndex({
        schema: 'public',
        table: 'Feedback',
        index: 'Feedback_reportId_idx_d163019e',
        columns: ['reportId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'Feedback',
        index: 'Feedback_userId_idx_a489d58a',
        columns: ['userId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'InstitutionCategory',
        index: 'InstitutionCategory_institutionId_idx_bab0e331',
        columns: ['institutionId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'Media',
        index: 'Media_byId_idx_222f39eb',
        columns: ['byId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'Message',
        index: 'Message_followUpInstitutionId_idx_171c358c',
        columns: ['followUpInstitutionId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'Message',
        index: 'Message_fromId_idx_932a1cba',
        columns: ['fromId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'Message',
        index: 'Message_reportId_idx_d163019e',
        columns: ['reportId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'Message',
        index: 'Message_toInstitutionId_idx_11e54c16',
        columns: ['toInstitutionId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'Message',
        index: 'Message_toInstitutionId_lastActivityAt_idx_6dd0af13',
        columns: ['toInstitutionId', { name: 'lastActivityAt', direction: 'desc' }],
      }),
      this.createIndex({
        schema: 'public',
        table: 'Message',
        index: 'Message_toUserId_idx_397e108f',
        columns: ['toUserId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'Message',
        index: 'Message_toUserId_lastActivityAt_idx_1d90cf83',
        columns: ['toUserId', { name: 'lastActivityAt', direction: 'desc' }],
      }),
      this.createIndex({
        schema: 'public',
        table: 'MessageReply',
        index: 'MessageReply_fromId_idx_932a1cba',
        columns: ['fromId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'MessageReply',
        index: 'MessageReply_messageId_createdAt_idx_e89f3ee4',
        columns: ['messageId', 'createdAt'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'MessageReply',
        index: 'MessageReply_messageId_idx_3cdded8d',
        columns: ['messageId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'ModAction',
        index: 'ModAction_at_idx_c315d7f0',
        columns: [{ name: 'at', direction: 'desc' }],
      }),
      this.createIndex({
        schema: 'public',
        table: 'ModAction',
        index: 'ModAction_byId_idx_222f39eb',
        columns: ['byId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'Notification',
        index: 'Notification_userId_createdAt_idx_36535c62',
        columns: ['userId', { name: 'createdAt', direction: 'desc' }],
      }),
      this.createIndex({
        schema: 'public',
        table: 'Notification',
        index: 'Notification_userId_idx_a489d58a',
        columns: ['userId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'PasswordReset',
        index: 'PasswordReset_userId_idx_a489d58a',
        columns: ['userId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'RefreshToken',
        index: 'RefreshToken_familyExpiresAt_idx_464bf9da',
        columns: ['familyExpiresAt'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'RefreshToken',
        index: 'RefreshToken_familyId_idx_3d03045e',
        columns: ['familyId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'RefreshToken',
        index: 'RefreshToken_userId_idx_a489d58a',
        columns: ['userId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'Report',
        index: 'Report_assigneeId_idx_fd12ae38',
        columns: ['assigneeId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'Report',
        index: 'Report_authorId_idx_e47547ed',
        columns: ['authorId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'Report',
        index: 'Report_createdAt_idx_61558396',
        columns: [{ name: 'createdAt', direction: 'desc' }],
      }),
      this.createIndex({
        schema: 'public',
        table: 'Report',
        index: 'Report_district_sector_cell_idx_4b66d20e',
        columns: ['district', 'sector', 'cell'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'Report',
        index: 'Report_flaggedAt_idx_9d7d5fe0',
        columns: ['flaggedAt'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'Report',
        index: 'Report_flaggedById_idx_5306ace7',
        columns: ['flaggedById'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'Report',
        index: 'Report_institutionId_idx_bab0e331',
        columns: ['institutionId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'Report',
        index: 'Report_leaderId_idx_f25e7cb1',
        columns: ['leaderId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'Report',
        index: 'Report_province_idx_c35be1ce',
        columns: ['province'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'Report',
        index: 'Report_status_category_idx_91e0c3fb',
        columns: ['status', 'category'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'Report',
        index: 'Report_umugandaById_idx_f7f5d6e8',
        columns: ['umugandaById'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'Report',
        index: 'Report_umugandaDate_idx_0ccc25bf',
        columns: ['umugandaDate'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'Report',
        index: 'Report_umugandaDoneById_idx_ccc75345',
        columns: ['umugandaDoneById'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'ReportComment',
        index: 'ReportComment_authorId_idx_e47547ed',
        columns: ['authorId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'ReportComment',
        index: 'ReportComment_reportId_createdAt_idx_809b61c2',
        columns: ['reportId', 'createdAt'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'ReportComment',
        index: 'ReportComment_reportId_idx_d163019e',
        columns: ['reportId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'ReportEvent',
        index: 'ReportEvent_byId_idx_222f39eb',
        columns: ['byId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'ReportEvent',
        index: 'ReportEvent_reportId_at_idx_6ad961a2',
        columns: ['reportId', 'at'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'ReportEvent',
        index: 'ReportEvent_reportId_idx_d163019e',
        columns: ['reportId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'ReportFollower',
        index: 'ReportFollower_reportId_idx_d163019e',
        columns: ['reportId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'ReportFollower',
        index: 'ReportFollower_userId_idx_a489d58a',
        columns: ['userId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'ReportPhoto',
        index: 'ReportPhoto_byId_idx_222f39eb',
        columns: ['byId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'ReportPhoto',
        index: 'ReportPhoto_reportId_idx_d163019e',
        columns: ['reportId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'ReportUpvote',
        index: 'ReportUpvote_reportId_idx_d163019e',
        columns: ['reportId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'ReportUpvote',
        index: 'ReportUpvote_userId_idx_a489d58a',
        columns: ['userId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'RevokedTokenFamily',
        index: 'RevokedTokenFamily_expiresAt_idx_6b6b8c10',
        columns: ['expiresAt'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'User',
        index: 'User_district_sector_cell_idx_4b66d20e',
        columns: ['district', 'sector', 'cell'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'User',
        index: 'User_institutionId_idx_bab0e331',
        columns: ['institutionId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'User',
        index: 'User_province_idx_c35be1ce',
        columns: ['province'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'User',
        index: 'User_role_leaderLevel_idx_bc4161df',
        columns: ['role', 'leaderLevel'],
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'Alert',
        foreignKey: {
          name: 'Alert_createdById_fkey',
          columns: ['createdById'],
          references: { schema: 'public', table: 'User', columns: ['id'] },
          onDelete: 'setNull',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'AlertAcknowledgment',
        foreignKey: {
          name: 'AlertAcknowledgment_alertId_fkey',
          columns: ['alertId'],
          references: { schema: 'public', table: 'Alert', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'AlertAcknowledgment',
        foreignKey: {
          name: 'AlertAcknowledgment_userId_fkey',
          columns: ['userId'],
          references: { schema: 'public', table: 'User', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'AuditEntry',
        foreignKey: {
          name: 'AuditEntry_actorId_fkey',
          columns: ['actorId'],
          references: { schema: 'public', table: 'User', columns: ['id'] },
          onDelete: 'setNull',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'Feedback',
        foreignKey: {
          name: 'Feedback_reportId_fkey',
          columns: ['reportId'],
          references: { schema: 'public', table: 'Report', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'Feedback',
        foreignKey: {
          name: 'Feedback_userId_fkey',
          columns: ['userId'],
          references: { schema: 'public', table: 'User', columns: ['id'] },
          onDelete: 'setNull',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'Institution',
        foreignKey: {
          name: 'Institution_leaderId_fkey',
          columns: ['leaderId'],
          references: { schema: 'public', table: 'User', columns: ['id'] },
          onDelete: 'setNull',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'InstitutionCategory',
        foreignKey: {
          name: 'InstitutionCategory_institutionId_fkey',
          columns: ['institutionId'],
          references: { schema: 'public', table: 'Institution', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'Media',
        foreignKey: {
          name: 'Media_byId_fkey',
          columns: ['byId'],
          references: { schema: 'public', table: 'User', columns: ['id'] },
          onDelete: 'setNull',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'Message',
        foreignKey: {
          name: 'Message_followUpInstitutionId_fkey',
          columns: ['followUpInstitutionId'],
          references: { schema: 'public', table: 'Institution', columns: ['id'] },
          onDelete: 'setNull',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'Message',
        foreignKey: {
          name: 'Message_fromId_fkey',
          columns: ['fromId'],
          references: { schema: 'public', table: 'User', columns: ['id'] },
          onDelete: 'setNull',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'Message',
        foreignKey: {
          name: 'Message_reportId_fkey',
          columns: ['reportId'],
          references: { schema: 'public', table: 'Report', columns: ['id'] },
          onDelete: 'setNull',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'Message',
        foreignKey: {
          name: 'Message_toInstitutionId_fkey',
          columns: ['toInstitutionId'],
          references: { schema: 'public', table: 'Institution', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'Message',
        foreignKey: {
          name: 'Message_toUserId_fkey',
          columns: ['toUserId'],
          references: { schema: 'public', table: 'User', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'MessageReply',
        foreignKey: {
          name: 'MessageReply_fromId_fkey',
          columns: ['fromId'],
          references: { schema: 'public', table: 'User', columns: ['id'] },
          onDelete: 'setNull',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'MessageReply',
        foreignKey: {
          name: 'MessageReply_messageId_fkey',
          columns: ['messageId'],
          references: { schema: 'public', table: 'Message', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'ModAction',
        foreignKey: {
          name: 'ModAction_byId_fkey',
          columns: ['byId'],
          references: { schema: 'public', table: 'User', columns: ['id'] },
          onDelete: 'setNull',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'Notification',
        foreignKey: {
          name: 'Notification_userId_fkey',
          columns: ['userId'],
          references: { schema: 'public', table: 'User', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'PasswordReset',
        foreignKey: {
          name: 'PasswordReset_userId_fkey',
          columns: ['userId'],
          references: { schema: 'public', table: 'User', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'RefreshToken',
        foreignKey: {
          name: 'RefreshToken_userId_fkey',
          columns: ['userId'],
          references: { schema: 'public', table: 'User', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'Report',
        foreignKey: {
          name: 'Report_assigneeId_fkey',
          columns: ['assigneeId'],
          references: { schema: 'public', table: 'User', columns: ['id'] },
          onDelete: 'setNull',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'Report',
        foreignKey: {
          name: 'Report_authorId_fkey',
          columns: ['authorId'],
          references: { schema: 'public', table: 'User', columns: ['id'] },
          onDelete: 'setNull',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'Report',
        foreignKey: {
          name: 'Report_flaggedById_fkey',
          columns: ['flaggedById'],
          references: { schema: 'public', table: 'User', columns: ['id'] },
          onDelete: 'setNull',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'Report',
        foreignKey: {
          name: 'Report_institutionId_fkey',
          columns: ['institutionId'],
          references: { schema: 'public', table: 'Institution', columns: ['id'] },
          onDelete: 'setNull',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'Report',
        foreignKey: {
          name: 'Report_leaderId_fkey',
          columns: ['leaderId'],
          references: { schema: 'public', table: 'User', columns: ['id'] },
          onDelete: 'setNull',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'Report',
        foreignKey: {
          name: 'Report_umugandaById_fkey',
          columns: ['umugandaById'],
          references: { schema: 'public', table: 'User', columns: ['id'] },
          onDelete: 'setNull',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'Report',
        foreignKey: {
          name: 'Report_umugandaDoneById_fkey',
          columns: ['umugandaDoneById'],
          references: { schema: 'public', table: 'User', columns: ['id'] },
          onDelete: 'setNull',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'ReportComment',
        foreignKey: {
          name: 'ReportComment_authorId_fkey',
          columns: ['authorId'],
          references: { schema: 'public', table: 'User', columns: ['id'] },
          onDelete: 'setNull',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'ReportComment',
        foreignKey: {
          name: 'ReportComment_reportId_fkey',
          columns: ['reportId'],
          references: { schema: 'public', table: 'Report', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'ReportEvent',
        foreignKey: {
          name: 'ReportEvent_byId_fkey',
          columns: ['byId'],
          references: { schema: 'public', table: 'User', columns: ['id'] },
          onDelete: 'setNull',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'ReportEvent',
        foreignKey: {
          name: 'ReportEvent_reportId_fkey',
          columns: ['reportId'],
          references: { schema: 'public', table: 'Report', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'ReportFollower',
        foreignKey: {
          name: 'ReportFollower_reportId_fkey',
          columns: ['reportId'],
          references: { schema: 'public', table: 'Report', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'ReportFollower',
        foreignKey: {
          name: 'ReportFollower_userId_fkey',
          columns: ['userId'],
          references: { schema: 'public', table: 'User', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'ReportPhoto',
        foreignKey: {
          name: 'ReportPhoto_byId_fkey',
          columns: ['byId'],
          references: { schema: 'public', table: 'User', columns: ['id'] },
          onDelete: 'setNull',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'ReportPhoto',
        foreignKey: {
          name: 'ReportPhoto_reportId_fkey',
          columns: ['reportId'],
          references: { schema: 'public', table: 'Report', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'ReportUpvote',
        foreignKey: {
          name: 'ReportUpvote_reportId_fkey',
          columns: ['reportId'],
          references: { schema: 'public', table: 'Report', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'ReportUpvote',
        foreignKey: {
          name: 'ReportUpvote_userId_fkey',
          columns: ['userId'],
          references: { schema: 'public', table: 'User', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'User',
        foreignKey: {
          name: 'User_institutionId_fkey',
          columns: ['institutionId'],
          references: { schema: 'public', table: 'Institution', columns: ['id'] },
          onDelete: 'setNull',
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
