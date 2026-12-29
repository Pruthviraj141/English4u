package com.pruthviraj.english4u;

final class SpeechPcm {
    static final int SAMPLE_RATE = 16000;
    static final int BYTES_PER_SAMPLE = 2;
    private static final long NANOS_PER_SECOND = 1000000000L;

    private SpeechPcm() {}

    static int firstSampleOffset(long gateNs, long firstFrame, long timestampFrame, long timestampNs, int byteCount) {
        long firstSampleNs = timestampNs + (firstFrame - timestampFrame) * NANOS_PER_SECOND / SAMPLE_RATE;
        long earlyNs = Math.max(0, gateNs - firstSampleNs);
        long skippedSamples = (earlyNs * SAMPLE_RATE + NANOS_PER_SECOND - 1) / NANOS_PER_SECOND;
        return (int) Math.min(byteCount, skippedSamples * BYTES_PER_SAMPLE);
    }
}
