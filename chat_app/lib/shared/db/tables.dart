import 'package:drift/drift.dart';

/// The phone's copy of the chats it has seen. Lists and history come from here, so reopening costs no data;
/// the server stays the source of truth and is read in pages after each conversation's change_seq.

@DataClassName('ConvRow')
class Convs extends Table {
  TextColumn get id => text()();
  TextColumn get kind => text()(); // direct, group, project
  TextColumn get projectId => text().nullable()();
  TextColumn get title => text().nullable()();
  TextColumn get avatarPath => text().nullable()();
  IntColumn get lastSeq => integer().withDefault(const Constant(0))();
  IntColumn get changeSeq => integer().withDefault(const Constant(0))();
  IntColumn get syncedChangeSeq => integer().withDefault(const Constant(0))(); // how far this phone has read
  IntColumn get loadedFromSeq => integer().withDefault(const Constant(1))(); // history on this phone starts here (older is loaded on scroll)
  DateTimeColumn get lastMessageAt => dateTime().nullable()();
  TextColumn get myRole => text().withDefault(const Constant('member'))();
  IntColumn get myReadSeq => integer().withDefault(const Constant(0))();
  DateTimeColumn get mutedUntil => dateTime().nullable()();
  BoolColumn get hasLeft => boolean().withDefault(const Constant(false))();
  TextColumn get preview => text().withDefault(const Constant(''))();
  @override
  Set<Column> get primaryKey => {id};
}

@DataClassName('MemberRow')
class Members extends Table {
  TextColumn get conversationId => text()();
  TextColumn get userId => text()();
  TextColumn get role => text().withDefault(const Constant('member'))();
  IntColumn get lastReadSeq => integer().withDefault(const Constant(0))();
  IntColumn get lastDeliveredSeq => integer().withDefault(const Constant(0))();
  DateTimeColumn get leftAt => dateTime().nullable()();
  @override
  Set<Column> get primaryKey => {conversationId, userId};
}

@DataClassName('ProfileRow')
class Profiles extends Table {
  TextColumn get id => text()();
  TextColumn get displayName => text()();
  TextColumn get kind => text()(); // studio, client, contractor, consultant, vendor
  TextColumn get company => text().withDefault(const Constant(''))();
  TextColumn get about => text().withDefault(const Constant(''))();
  TextColumn get avatarPath => text().nullable()();
  BoolColumn get deleted => boolean().withDefault(const Constant(false))();
  @override
  Set<Column> get primaryKey => {id};
}

@DataClassName('MsgRow')
@TableIndex(name: 'msgs_conv_seq', columns: {#conversationId, #seq})
class Msgs extends Table {
  TextColumn get id => text()();
  TextColumn get conversationId => text()();
  IntColumn get seq => integer()();
  IntColumn get changeSeq => integer()();
  TextColumn get senderId => text()();
  TextColumn get clientId => text()();
  TextColumn get kind => text()(); // text, image, file, voice, drawing, approval, checkpoint, system
  TextColumn get body => text().nullable()();
  TextColumn get replyTo => text().nullable()();
  TextColumn get mentions => text().withDefault(const Constant('[]'))(); // JSON list of user ids
  TextColumn get attachmentId => text().nullable()();
  TextColumn get meta => text().withDefault(const Constant('{}'))(); // JSON object
  DateTimeColumn get createdAt => dateTime()();
  DateTimeColumn get editedAt => dateTime().nullable()();
  DateTimeColumn get deletedAt => dateTime().nullable()();
  @override
  Set<Column> get primaryKey => {id};
}

@DataClassName('ReactRow')
class Reacts extends Table {
  TextColumn get messageId => text()();
  TextColumn get userId => text()();
  TextColumn get emoji => text()();
  @override
  Set<Column> get primaryKey => {messageId, userId, emoji};
}

@DataClassName('AttRow')
class Atts extends Table {
  TextColumn get id => text()();
  TextColumn get conversationId => text()();
  TextColumn get uploaderId => text()();
  TextColumn get path => text()();
  TextColumn get mime => text()();
  IntColumn get bytes => integer()();
  TextColumn get name => text().withDefault(const Constant(''))();
  IntColumn get width => integer().nullable()();
  IntColumn get height => integer().nullable()();
  IntColumn get durationMs => integer().nullable()();
  TextColumn get localPath => text().nullable()(); // the copy on this phone, for files it sent
  @override
  Set<Column> get primaryKey => {id};
}

/// Messages waiting to go out. Each has its client id from the start, so a retry can never send it twice.
@DataClassName('OutRow')
class Outbox extends Table {
  TextColumn get clientId => text()();
  TextColumn get conversationId => text()();
  TextColumn get kind => text()();
  TextColumn get body => text().nullable()();
  TextColumn get replyTo => text().nullable()();
  TextColumn get mentions => text().withDefault(const Constant('[]'))();
  TextColumn get meta => text().withDefault(const Constant('{}'))();
  TextColumn get attachmentId => text().nullable()();
  TextColumn get localPath => text().nullable()();
  TextColumn get mime => text().nullable()();
  TextColumn get fileName => text().nullable()();
  IntColumn get bytes => integer().nullable()();
  IntColumn get width => integer().nullable()();
  IntColumn get height => integer().nullable()();
  IntColumn get durationMs => integer().nullable()();
  BoolColumn get uploaded => boolean().withDefault(const Constant(false))();
  TextColumn get state => text().withDefault(const Constant('pending'))(); // pending, failed
  TextColumn get error => text().nullable()();
  IntColumn get attempts => integer().withDefault(const Constant(0))();
  DateTimeColumn get createdAt => dateTime()();
  @override
  Set<Column> get primaryKey => {clientId};
}
