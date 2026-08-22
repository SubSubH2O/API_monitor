## Functional Requirements

1. User should be able to register, log in, and log out
2. Only logged-in user can add a URL to monitor
3. User can simultaneously monitor a maximum of 2 websites
4. User should be able to view their list of monitored URLs
5. User should be able to pause and resume a monitor
6. User should be able to delete a monitor by clicking the delete button
7. Deleting a monitor should automatically delete all associated check logs
8. User A cannot see or access user B's monitor or logs
9. User should be able to view the log of requests and responses for each URL
10. The system should automatically fire a request to the URL
11. The system should record the response from the URL (status code, latency in ms, timestamp, and error snippet if unhealthy)
12. System must validate URL format (`http://` or `https://`) and reject loopback/internal IP addresses (`localhost`, `127.0.0.1`, private IP ranges) to prevent SSRF

## Non-Functional Requirements

1. The URL should be checked every 5 minutes
2. It should wait for 10 seconds before considering a request timed out
3. If a check failed due to a 5xx server error or timeout, retry for another 2 times after a short delay (2-5 seconds). No retries for 4xx client errors
4. If healthy, only store status code, latency in ms, timestamp, and success status
5. If unhealthy, store response error message truncated to maximum 1,000 characters to save database storage
6. All database operations storing response error payloads must use parameterized queries to prevent SQL injection vulnerabilities
