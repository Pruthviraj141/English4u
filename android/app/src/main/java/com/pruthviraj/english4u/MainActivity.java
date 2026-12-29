package com.pruthviraj.english4u;

import android.os.Bundle;
import androidx.core.splashscreen.SplashScreen;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        SplashScreen.installSplashScreen(this);
        registerPlugin(InstalledSpeechPlugin.class);
        registerPlugin(DeviceNarratorPlugin.class);
        registerPlugin(BufferedSpeechPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
