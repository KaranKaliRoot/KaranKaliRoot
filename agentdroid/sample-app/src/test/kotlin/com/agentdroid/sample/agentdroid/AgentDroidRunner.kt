/**
 * JUnit Rule that starts and manages an AgentDroidSession for testing.
 *
 * Note: In the updated architecture, the AgentDroidSession is created directly
 * in the @Test method with the composeRule. This runner is kept for backwards
 * compatibility but delegates to direct session management.
 *
 * Usage:
 * class MyAppTest {
 *     @get:Rule
 *     val composeRule = createAndroidComposeRule<MainActivity>()
 *
 *     @Test
 *     fun testSomething() {
 *         // Direct session management (preferred):
 *         val session = AgentDroidSession(composeRule) { composeRule.activity as Activity }
 *         val port = session.start()
 *         session.shutdown()
 *     }
 * }
 */
class AgentDroidRunner {

    // Not used in the new architecture; session created directly in tests
}