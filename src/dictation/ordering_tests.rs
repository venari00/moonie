use super::{Output, ordered::Ordered};
use serde_json::{Value, json};
use std::sync::{Arc, Mutex};
use tokio::sync::watch;

fn ack(id: &str, previous: Option<&str>) -> Value {
    json!({"type":"input_audio_buffer.committed", "item_id":id, "previous_item_id":previous})
}
fn delta(id: &str, words: &str) -> Value {
    json!({"type":"conversation.item.input_audio_transcription.delta", "item_id":id, "delta":words})
}
fn done(id: &str, words: &str) -> Value {
    json!({"type":"conversation.item.input_audio_transcription.completed", "item_id":id, "transcript":words})
}
fn exercise(f: impl FnOnce(&mut Ordered, &mut Output)) -> Vec<Value> {
    let (_tx, cancel) = watch::channel(false);
    let events = Arc::new(Mutex::new(Vec::new()));
    let record = events.clone();
    let mut out = Output::new(8, Arc::new(move |v| record.lock().unwrap().push(v)), cancel);
    f(&mut Ordered::default(), &mut out);
    drop(out);
    Arc::try_unwrap(events).unwrap().into_inner().unwrap()
}

#[test]
fn stale_replies_and_duplicate_acks_never_write_twice() {
    let events = exercise(|queue, out| {
        queue.event(&delta("a", "Ear"), out).unwrap();
        queue.commit(true, true).unwrap();
        queue.event(&done("a", "Early."), out).unwrap();
        assert!(!queue.can_commit());
        assert!(!queue.deliver(out).unwrap());
        queue.event(&ack("a", None), out).unwrap();
        queue.event(&ack("a", None), out).unwrap();
        assert!(!queue.deliver(out).unwrap());
        queue.commit(true, false).unwrap();
        queue.event(&delta("a", "stale"), out).unwrap();
        queue.event(&done("a", "Wrong."), out).unwrap();
        queue.event(&ack("b", Some("a")), out).unwrap();
        queue.event(&done("b", "Last."), out).unwrap();
        queue.event(&done("b", "Wrong."), out).unwrap();
        assert!(queue.deliver(out).unwrap());
    });
    assert_eq!(events.len(), 3);
    assert_eq!(events[0]["text"], "Ear");
    assert_eq!(events[1]["text"], "Early.");
    assert_eq!(events[2]["text"], "Last.");
    assert_eq!(events[2]["seq"], 1);
}

#[test]
fn silent_turn_retains_sequence_and_later_turns_cannot_overtake() {
    let events = exercise(|queue, out| {
        queue.commit(true, true).unwrap();
        queue.event(&ack("a", None), out).unwrap();
        queue.commit(false, true).unwrap();
        queue.event(&delta("b", "not for a"), out).unwrap();
        queue.commit(true, true).unwrap();
        queue.event(&ack("b", Some("a")), out).unwrap();
        queue.event(&done("b", "Third."), out).unwrap();
        queue.commit(false, false).unwrap();
        assert!(!queue.can_commit());
        assert!(!queue.deliver(out).unwrap());
        queue.event(&done("a", "First."), out).unwrap();
        assert!(queue.deliver(out).unwrap());
    });
    assert_eq!(events.len(), 4);
    for (i, text) in ["First.", "", "Third.", ""].into_iter().enumerate() {
        assert_eq!(events[i]["event"], "final");
        assert_eq!(events[i]["seq"], i);
        assert_eq!(events[i]["text"], text);
        assert_eq!(events[i]["more"], i < 3);
    }
}

#[test]
fn disallow_unknown_finals_and_conflicting_commit_chain() {
    assert!(
        exercise(|queue, out| {
            assert_eq!(queue.event(&done("unknown", "bad"), out), Err("protocol"));
            queue.commit(true, true).unwrap();
            assert_eq!(queue.commit(true, true), Err("protocol"));
            queue.event(&ack("a", None), out).unwrap();
            queue.commit(true, true).unwrap();
            assert_eq!(queue.event(&ack("b", Some("other")), out), Err("protocol"));
        })
        .is_empty()
    );
}

#[test]
fn network_failure_keeps_newer_results_for_copy_without_guessing_a_position() {
    let events = exercise(|queue, out| {
        queue.commit(true, true).unwrap();
        queue.event(&ack("a", None), out).unwrap();
        queue.event(&done("a", "Inserted."), out).unwrap();
        assert!(!queue.deliver(out).unwrap());
        queue.commit(true, true).unwrap();
        queue.event(&ack("b", Some("a")), out).unwrap();
        queue.event(&delta("b", "Still partial"), out).unwrap();
        queue.commit(true, false).unwrap();
        queue.event(&ack("c", Some("b")), out).unwrap();
        queue.event(&done("c", "Last."), out).unwrap();
        assert!(!queue.deliver(out).unwrap());
        queue.recover(out);
    });
    assert_eq!(events.len(), 3);
    assert_eq!(
        events[2],
        json!({"event":"recovery","id":8,"seq":1,"phrases":["Still partial","Last."]})
    );
}
