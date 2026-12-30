package com.pruthviraj.english4u;

final class CaptureInput {
    private int deviceId;

    // Zero means Android has not reported a routed device yet.
    String observe(int deviceId, boolean silenced, boolean gateOpen) {
        boolean changed = this.deviceId != 0 && deviceId != 0 && this.deviceId != deviceId;
        if (deviceId != 0) this.deviceId = deviceId;
        if (silenced) return "MIC_SILENCED";
        if (changed && gateOpen) return "MIC_ROUTE_CHANGED";
        return null;
    }
}
