/// What happened to each item of a bulk action: the ids that went through and the error of each
/// one that did not.
class BulkOutcome {
  final List<String> done;
  final Map<String, Object> failed;

  const BulkOutcome({required this.done, required this.failed});
}

/// Runs [action] for every id, a few at a time so a long list neither floods the server nor takes
/// one round trip per item. Every id is tried; one failure does not stop the rest.
Future<BulkOutcome> runForEach(
  List<String> ids,
  Future<void> Function(String id) action, {
  int parallel = 3,
}) async {
  final done = <String>[];
  final failed = <String, Object>{};
  for (var start = 0; start < ids.length; start += parallel) {
    final batch = ids.skip(start).take(parallel);
    await Future.wait(batch.map((id) async {
      try {
        await action(id);
        done.add(id);
      } on Exception catch (error) {
        failed[id] = error;
      }
    }));
  }
  return BulkOutcome(done: done, failed: failed);
}
