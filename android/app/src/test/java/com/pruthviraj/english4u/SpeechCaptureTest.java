package com.pruthviraj.english4u;

import org.junit.Test;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

public class SpeechCaptureTest {
    @Test public void dropsNarratorFramesAndRetainsTheFirstLearnerSamples() {
        long timestamp = 5_000_000_000L;
        assertEquals(160, SpeechPcm.firstSampleOffset(timestamp + 5_000_000, 0, 0, timestamp, 160));
        assertEquals(80, SpeechPcm.firstSampleOffset(timestamp + 2_500_000, 0, 0, timestamp, 160));
        assertEquals(2, SpeechPcm.firstSampleOffset(timestamp + 1, 0, 0, timestamp, 160));
        assertEquals(0, SpeechPcm.firstSampleOffset(timestamp, 0, 0, timestamp, 160));
        assertEquals(0, SpeechPcm.firstSampleOffset(timestamp + 5_000_000, 80, 0, timestamp, 160));
    }

    @Test public void aRouteChangeDuringListeningEndsTheTurnButWarmupCanReroute() {
        CaptureInput input = new CaptureInput();
        assertNull(input.observe(2, false, false));
        assertNull(input.observe(7, false, false));
        assertNull(input.observe(0, false, true));
        assertNull(input.observe(7, false, true));
        assertEquals("MIC_ROUTE_CHANGED", input.observe(2, false, true));
    }

    @Test public void aSilencedRecorderCannotOpenTheGateOrKeepListening() {
        CaptureInput input = new CaptureInput();
        assertEquals("MIC_SILENCED", input.observe(2, true, false));
        assertEquals("MIC_SILENCED", input.observe(2, true, true));
    }

    @Test public void duplicateTimestampsUpdateOneSegmentAndKeepActualRepetition() {
        SpeechSegments segments = new SpeechSegments();
        segments.append(timed("I can", 0, 250));
        segments.append(timed("I can't", 0, 250));
        segments.append(timed("wait", 850));
        segments.append(timed("wait", 850));
        segments.append(timed("wait", 1200));
        assertFalse(segments.hasPartial());
        assertEquals("I can't wait wait", segments.live());
        assertEquals("I can't wait wait wait", segments.finish(timed("wait", 1600)));
        assertEquals("I can't wait wait for the train", segments.finish(timed("for the train", 1600, 1700, 1800)));
        assertEquals("I can't wait wait for the train", segments.finish(timed("I can't wait wait for the train", 0, 250, 850, 1200, 1600, 1700, 1800)));
    }

    @Test public void unknownTimestampsDoNotEraseRepeatedSpeech() {
        SpeechSegments segments = new SpeechSegments();
        segments.append(new SpeechSegments.Result("yes"));
        segments.append(new SpeechSegments.Result("yes"));
        assertEquals("yes yes", segments.live());
        assertFalse(segments.hasPartial());
        segments.revise(new SpeechSegments.Result("yes yes please"));
        assertEquals("yes yes", segments.live());
        assertTrue(segments.hasPartial());
        assertEquals("yes yes, please", segments.finish(new SpeechSegments.Result("yes yes, please")));
    }

    @Test public void finalTailCanCorrectPartOfASegmentAndKeepTheLastWord() {
        SpeechSegments segments = new SpeechSegments();
        segments.append(timed("I picked a red", 10, 220, 380, 490));
        segments.append(timed("coat", 830));
        segments.revise(timed("blue coat", 490, 830));
        assertEquals("I picked a blue coat", segments.live());
        assertEquals("I picked a blue coat today.", segments.finish(timed("blue coat today.", 490, 830, 1330)));
        assertEquals("I never picked a coat.", segments.finish(new SpeechSegments.Result("I never picked a coat.")));
    }

    @Test public void timedSegmentsStayInOrderAndReplaceOnlyTheirOverlap() {
        SpeechSegments segments = new SpeechSegments();
        segments.append(timed("Please turn on", 15, 200, 400));
        segments.append(timed("the lamp", 640, 800));
        segments.append(timed("turn off", 200, 400));
        assertEquals("Please turn off the lamp", segments.live());
        assertEquals(segments.live(), segments.finish(new SpeechSegments.Result("")));
    }

    private static SpeechSegments.Result timed(String text, long... timestamps) {
        return new SpeechSegments.Result(text, timestamps[0], timestamps[timestamps.length - 1], timestamps);
    }
}
