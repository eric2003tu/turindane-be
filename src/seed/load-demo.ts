import { chunks } from '../common/batch.js';
import type { Db } from '../prisma/db.js';
import type { DemoRows } from './demo-rows.js';

/** Rows per INSERT: well under Postgres's 65,535 parameters for the widest table. */
const CHUNK = 1000;

/**
 * Replaces everything in the database with the demo world, in one transaction: if any step fails,
 * the database is left as it was. Sign-ins, uploads and password resets go too, since the people
 * they belong to are replaced. Returns how many rows went into each table.
 */
export async function loadDemo(db: Db, rows: DemoRows, onStep: (step: string) => void = () => {}): Promise<Record<string, number>> {
  return db.transaction(async (tx) => {
    onStep('Emptying the tables');
    await tx.execute(
      tx.raw.sql`TRUNCATE TABLE
        "AuditEntry", "Feedback", "ModAction", "Notification", "MessageReply", "Message",
        "AlertAcknowledgment", "Alert", "ReportFollower", "ReportUpvote", "ReportComment", "ReportEvent",
        "ReportPhoto", "Report", "InstitutionCategory", "RefreshToken", "RevokedTokenFamily",
        "PasswordReset", "Media", "User", "Institution", "Settings"
        RESTART IDENTITY CASCADE`
        .affectedCount()
        .build(),
    );

    const counts: Record<string, number> = {};
    const write = async <T>(table: string, list: T[], insert: (part: T[]) => Promise<unknown>) => {
      onStep(`${table}: ${list.length}`);
      for (const part of chunks(list, CHUNK)) await insert(part);
      counts[table] = list.length;
    };
    const s = tx.sql.public;

    await write('Settings', [rows.settings], (part) => tx.execute(s.Settings.insert(part).build()));
    // Institutions and their leaders point at each other: institutions first, leaders once the people exist.
    await write('Institution', rows.institutions, (part) => tx.execute(s.Institution.insert(part).build()));
    await write('InstitutionCategory', rows.institutionCategories, (part) => tx.execute(s.InstitutionCategory.insert(part).build()));
    await write('User', rows.users, (part) => tx.execute(s.User.insert(part).build()));
    for (const { id, leaderId } of rows.leaders) await tx.orm.public.Institution.where({ id }).updateFirst({ leaderId });

    await write('Report', rows.reports, (part) => tx.execute(s.Report.insert(part).build()));
    // Reports keep the numbers people know them by (TR-3042), so new ones continue after the highest.
    await tx.execute(
      tx.raw.sql`SELECT setval(pg_get_serial_sequence('"Report"', 'number'), (SELECT COALESCE(MAX("number"), 0) + 1 FROM "Report"), false)`.affectedCount().build(),
    );
    await write('ReportPhoto', rows.photos, (part) => tx.execute(s.ReportPhoto.insert(part).build()));
    await write('ReportEvent', rows.events, (part) => tx.execute(s.ReportEvent.insert(part).build()));
    await write('ReportComment', rows.comments, (part) => tx.execute(s.ReportComment.insert(part).build()));
    await write('ReportUpvote', rows.upvotes, (part) => tx.execute(s.ReportUpvote.insert(part).build()));
    await write('ReportFollower', rows.followers, (part) => tx.execute(s.ReportFollower.insert(part).build()));

    await write('Alert', rows.alerts, (part) => tx.execute(s.Alert.insert(part).build()));
    await write('AlertAcknowledgment', rows.acknowledgments, (part) => tx.execute(s.AlertAcknowledgment.insert(part).build()));
    await write('Message', rows.messages, (part) => tx.execute(s.Message.insert(part).build()));
    await write('MessageReply', rows.replies, (part) => tx.execute(s.MessageReply.insert(part).build()));
    await write('Notification', rows.notifications, (part) => tx.execute(s.Notification.insert(part).build()));
    await write('ModAction', rows.modActions, (part) => tx.execute(s.ModAction.insert(part).build()));
    await write('Feedback', rows.feedback, (part) => tx.execute(s.Feedback.insert(part).build()));
    await write('AuditEntry', rows.audit, (part) => tx.execute(s.AuditEntry.insert(part).build()));
    return counts;
  });
}
