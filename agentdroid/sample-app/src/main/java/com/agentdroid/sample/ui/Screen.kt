package com.agentdroid.sample.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextField
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

sealed interface ScreenState {
    data object Login : ScreenState
    data object List : ScreenState
    data object Settings : ScreenState
}

@Composable
fun Screen(
    screenState: ScreenState,
    onScreenChange: (ScreenState) -> Unit
) {
    when (screenState) {
        is ScreenState.Login -> LoginScreen(onNavigate = onScreenChange)
        is ScreenState.List -> ListScreen(onNavigate = onScreenChange)
        is ScreenState.Settings -> SettingsScreen(onNavigate = onScreenChange)
    }
}

@Composable
fun LoginScreen(onNavigate: (ScreenState) -> Unit) {
    var username by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(16.dp),
        verticalArrangement = Arrangement.Center,
        horizontalAlignment = Alignment.CenterHorizontally
    ) {
        Text(
            text = "AgentDroid Login",
            fontSize = 24.sp,
            fontWeight = FontWeight.Bold,
            modifier = Modifier.testTag("login_title")
        )

        Spacer(modifier = Modifier.height(16.dp))

        TextField(
            value = username,
            onValueChange = { username = it },
            label = { Text("Username") },
            modifier = Modifier
                .fillMaxWidth()
                .testTag("username_field"),
            singleLine = true
        )

        Spacer(modifier = Modifier.height(8.dp))

        TextField(
            value = password,
            onValueChange = { password = it },
            label = { Text("Password") },
            modifier = Modifier
                .fillMaxWidth()
                .testTag("password_field"),
            singleLine = true
        )

        Spacer(modifier = Modifier.height(16.dp))

        Button(
            onClick = { onNavigate(ScreenState.List) },
            modifier = Modifier
                .fillMaxWidth()
                .testTag("login_button")
        ) {
            Text("Login")
        }
    }
}

@Composable
fun ListScreen(onNavigate: (ScreenState) -> Unit) {
    val items = remember { mutableStateListOf("Note 1", "Note 2", "Note 3") }
    var newItemText by remember { mutableStateOf("") }
    var shouldCrash by remember { mutableStateOf(false) }

    val scrollState = rememberScrollState()

    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(scrollState)
            .padding(16.dp)
    ) {
        // Simple Header Row avoiding experimental TopAppBar
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(vertical = 8.dp)
                .testTag("list_header"),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Button(
                onClick = { onNavigate(ScreenState.Login) },
                modifier = Modifier.testTag("back_button")
            ) {
                Text("< Back")
            }
            Text(
                text = "Notes List",
                fontSize = 20.sp,
                fontWeight = FontWeight.Bold,
                modifier = Modifier.testTag("list_title")
            )
            Button(
                onClick = { onNavigate(ScreenState.Settings) },
                modifier = Modifier.testTag("settings_button")
            ) {
                Text("Settings")
            }
        }

        Spacer(modifier = Modifier.height(16.dp))

        TextField(
            value = newItemText,
            onValueChange = { newItemText = it },
            label = { Text("New Note") },
            modifier = Modifier
                .fillMaxWidth()
                .testTag("new_note_field"),
            singleLine = true
        )

        Spacer(modifier = Modifier.height(8.dp))

        Button(
            onClick = {
                if (newItemText.isNotBlank()) {
                    items.add(newItemText)
                    newItemText = ""
                }
            },
            modifier = Modifier
                .fillMaxWidth()
                .testTag("add_note_button")
        ) {
            Text("Add Note")
        }

        Spacer(modifier = Modifier.height(16.dp))

        items.forEachIndexed { index, item ->
            Card(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(vertical = 4.dp)
                    .testTag("note_item_$index")
            ) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(12.dp),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text(text = item, fontSize = 16.sp)
                    Button(
                        onClick = { if (index in items.indices) items.removeAt(index) },
                        modifier = Modifier.testTag("delete_note_$index"),
                        colors = ButtonDefaults.buttonColors(containerColor = Color(0xFFB00020))
                    ) {
                        Text("Delete")
                    }
                }
            }
        }

        Spacer(modifier = Modifier.height(24.dp))

        // Intentional crash button for self-testing crash trapping
        Button(
            onClick = { shouldCrash = true },
            modifier = Modifier
                .fillMaxWidth()
                .testTag("crash_button"),
            colors = ButtonDefaults.buttonColors(containerColor = Color.Red)
        ) {
            Text("Trigger Crash (Intentional)", color = Color.White)
        }

        if (shouldCrash) {
            throw IllegalStateException("Intentional crash for AgentDroid testing - this is expected!")
        }
    }
}

@Composable
fun SettingsScreen(onNavigate: (ScreenState) -> Unit) {
    var notificationsEnabled by remember { mutableStateOf(true) }
    var darkModeEnabled by remember { mutableStateOf(false) }
    var brokenSwitchState by remember { mutableStateOf(false) }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(16.dp),
        verticalArrangement = Arrangement.Top
    ) {
        // Header Row avoiding experimental TopAppBar
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(vertical = 8.dp)
                .testTag("settings_header"),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Button(
                onClick = { onNavigate(ScreenState.List) },
                modifier = Modifier.testTag("settings_back_button")
            ) {
                Text("< Back to Notes")
            }
            Text(
                text = "Settings",
                fontSize = 20.sp,
                fontWeight = FontWeight.Bold,
                modifier = Modifier.testTag("settings_title")
            )
        }

        Spacer(modifier = Modifier.height(16.dp))

        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(vertical = 8.dp)
                .testTag("notifications_row"),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Text("Notifications", fontSize = 16.sp)
            Switch(
                checked = notificationsEnabled,
                onCheckedChange = { notificationsEnabled = it },
                modifier = Modifier.testTag("notifications_switch")
            )
        }

        Spacer(modifier = Modifier.height(8.dp))

        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(vertical = 8.dp)
                .testTag("dark_mode_row"),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Text("Dark Mode", fontSize = 16.sp)
            Switch(
                checked = darkModeEnabled,
                onCheckedChange = { darkModeEnabled = it },
                modifier = Modifier.testTag("dark_mode_switch")
            )
        }

        Spacer(modifier = Modifier.height(8.dp))

        // Intentional broken state bug for testing behavioral bug detection
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(vertical = 8.dp)
                .testTag("broken_switch_row"),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Text("Broken Switch (Intentional Bug)", fontSize = 16.sp)
            Switch(
                checked = brokenSwitchState,
                onCheckedChange = { /* Intentionally does NOT update state - bug for testing */ },
                modifier = Modifier.testTag("broken_switch")
            )
        }
    }
}