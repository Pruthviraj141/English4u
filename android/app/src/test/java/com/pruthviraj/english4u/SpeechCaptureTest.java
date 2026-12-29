package com.pruthviraj.english4u;

import org.junit.Test;
import static org.junit.Assert.assertEquals;

public class SpeechCaptureTest {
    @Test public void dropsNarratorFramesAndRetainsTheFirstLearnerSamples() {
        long timestamp = 5_000_000_000L;
        assertEquals(160, SpeechPcm.firstSampleOffset(timestamp + 5_000_000, 0, 0, timestamp, 160));
        assertEquals(80, SpeechPcm.firstSampleOffset(timestamp + 2_500_000, 0, 0, timestamp, 160));
        assertEquals(2, SpeechPcm.firstSampleOffset(timestamp + 1, 0, 0, timestamp, 160));
        assertEquals(0, SpeechPcm.firstSampleOffset(timestamp, 0, 0, timestamp, 160));
        assertEquals(0, SpeechPcm.firstSampleOffset(timestamp + 5_000_000, 80, 0, timestamp, 160));
    }

    @Test public void duplicateTimestampsUpdateOneSegmentAndKeepActualRepetition() {
        SpeechSegments segments = new SpeechSegments();
        segments.append("I can", 0);
        segments.append("I can't", 0);
        segments.append("wait", 850);
        segments.append("wait", 850);
        segments.append("wait", 1200);
        assertEquals("I can't wait wait for the train", segments.withPartial("for the train", 1600));
        assertEquals("I can't wait wait for the train", segments.withPartial("I can't wait wait for the train", 0));
        assertEquals("I can't wait wait", segments.withPartial("", -1));
    }

    @Test public void unknownTimestampsDoNotEraseRepeatedSpeech() {
        SpeechSegments segments = new SpeechSegments();
        segments.append("yes", -1);
        segments.append("yes", -1);
        assertEquals("yes yes", segments.withPartial("", -1));
    }
}
