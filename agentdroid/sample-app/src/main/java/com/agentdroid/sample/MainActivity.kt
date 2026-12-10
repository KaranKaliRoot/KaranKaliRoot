package com.agentdroid.sample

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import com.agentdroid.sample.ui.Screen
import com.agentdroid.sample.ui.ScreenState

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent {
            MaterialTheme {
                val screenState = remember { mutableStateOf<ScreenState>(ScreenState.Login) }
                Screen(screenState = screenState.value, onScreenChange = { screenState.value = it })
            }
        }
    }
}