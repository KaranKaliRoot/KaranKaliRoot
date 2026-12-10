package com.agentdroid.sample

import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextInput
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class MainActivityTest {

    @get:Rule
    val composeRule = createAndroidComposeRule<MainActivity>()

    @Test
    fun loginScreen_isDisplayed() {
        composeRule.onNodeWithTag("username_field").assertIsDisplayed()
        composeRule.onNodeWithTag("password_field").assertIsDisplayed()
        composeRule.onNodeWithTag("login_button").assertIsDisplayed()
    }

    @Test
    fun canNavigateToListScreen() {
        composeRule.onNodeWithTag("username_field").performTextInput("testuser")
        composeRule.onNodeWithTag("password_field").performTextInput("testpass")
        composeRule.onNodeWithTag("login_button").performClick()
        composeRule.onNodeWithTag("list_title").assertIsDisplayed()
    }

    @Test
    fun canNavigateToSettingsScreen() {
        composeRule.onNodeWithTag("username_field").performTextInput("testuser")
        composeRule.onNodeWithTag("password_field").performTextInput("testpass")
        composeRule.onNodeWithTag("login_button").performClick()
        composeRule.onNodeWithTag("settings_button").performClick()
        composeRule.onNodeWithTag("settings_title").assertIsDisplayed()
    }
}