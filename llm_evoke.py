"""
LLM Email Classifier using Google Gemini
=========================================

This module handles the AI-powered classification of emails to determine
if they are job application-related, and if so, extracts relevant information.

The main function is:
    extract_email_info_using_gemini(email_text) -> dict
    
This uses Google's Gemini model to:
    1. Classify if an email is job/internship related
    2. Extract company name, job title, and status if applicable

Why use an LLM for this?
    - Job emails come in many formats (LinkedIn, direct, recruiter, etc.)
    - Rule-based parsing would miss many variations
    - LLMs can understand context and extract structured data from unstructured text

Usage:
    from llm_evoke import extract_email_info_using_gemini
    
    result = extract_email_info_using_gemini(email_body_text)
    if result['is_job_application']:
        print(f"Company: {result['company_name']}")
        print(f"Position: {result['job_title']}")
"""

# =============================================================================
# IMPORTS

import os
import json
import re

from google import genai
from dotenv import load_dotenv

# Load environment variables from .env file
load_dotenv()


# =============================================================================
# GEMINI CLIENT SETUP
# =============================================================================

# Initialize the Gemini client with API key from environment
# Make sure GOOGLE_API_KEY is set in your .env file
client = genai.Client(api_key=os.getenv("GOOGLE_API_KEY"))

# Model to use for classification
# Gemini 2.5 Flash is fast and cost-effective for this use case
GEMINI_MODEL = "gemini-2.5-flash"


# =============================================================================
# HELPER FUNCTIONS
# =============================================================================

def _create_empty_result(skipped: bool = False, reason: str = None) -> dict:
    """
    Create an empty result dictionary with all fields set to None.
    
    This is used when:
        - The email is not a job application (skipped=True)
        - An error occurred during processing
    
    Args:
        skipped: Whether this email was intentionally skipped
        reason: Human-readable explanation of why it was skipped
        
    Returns:
        Dictionary with all fields set to None and metadata
    """
    return {
        "company_name": None,
        "job_title": None,
        "status": None,
        "email_id": None,
        "is_job_application": False,
        "skipped": skipped,
        "reasoning": reason
    }


def _build_classification_prompt(email_text: str) -> str:
    """
    Build the prompt for the LLM to classify and extract email information.
    
    The prompt is structured to:
        1. First classify if it's a job-related email
        2. Then extract relevant details if applicable
    
    Args:
        email_text: The plain text content of the email
        
    Returns:
        Formatted prompt string for the LLM
    """
    prompt = f"""Analyze this email and extract information:

STEP 1: Determine if this is a job or internship application email.
Consider these as job/internship emails:
- Application confirmations ("We received your application", "Thank you for applying")
- Interview invitations or scheduling
- Job/internship offers
- Rejection letters ("Unfortunately", "We decided to move forward with other candidates")
- Status updates about applications
- Recruiter outreach for specific positions

NOT job/internship emails:
- Marketing emails or promotions
- Surveys (like usability studies, feedback requests)
- Newsletter subscriptions
- Account notifications (password reset, login alerts)
- General promotional content
- Event invitations unrelated to job applications

STEP 2: If it IS a job/internship email, extract the details. If NOT, leave fields as null.

Return ONLY a JSON object with these fields:
{{
    "is_job_application": true or false,
    "reasoning": "brief 1-sentence explanation of your classification",
    "company_name": "company name" or null,
    "job_title": "position title" or null,
    "status": "applied" or "interview" or "offer" or "rejected" or "pending" or null,
    "email_id": "any reference number mentioned" or null
}}

Email:
{email_text}
"""
    return prompt


def _parse_llm_response(response_text: str) -> dict:
    """
    Parse the JSON response from the LLM.
    
    The LLM should return JSON, but sometimes it includes markdown formatting
    or extra text. This function tries multiple approaches to extract the JSON.
    
    Args:
        response_text: Raw text response from the LLM
        
    Returns:
        Parsed dictionary, or None if parsing fails
    """
    # Try 1: Direct JSON parse (ideal case)
    try:
        return json.loads(response_text)
    except json.JSONDecodeError:
        pass
    
    # Try 2: Find JSON object in the text (LLM might add explanation text)
    match = re.search(r'\{[\s\S]+\}', response_text)
    if match:
        try:
            return json.loads(match.group(0))
        except json.JSONDecodeError:
            pass
    
    # Failed to parse
    return None


# =============================================================================
# MAIN EXTRACTION FUNCTION
# =============================================================================

def extract_email_info_using_gemini(email_text: str) -> dict:
    """
    Extract job application info from email text using Gemini LLM.
    
    This is the main function of this module. It sends the email text to
    Gemini, which classifies it and extracts relevant information.
    
    The function:
        1. Builds a prompt with the email text
        2. Sends it to Gemini for analysis
        3. Parses the JSON response
        4. Returns structured data about the email
    
    Args:
        email_text: The plain text body of the email to analyze
        
    Returns:
        Dictionary with the following keys:
            - is_job_application: bool - Whether this is a job-related email
            - reasoning: str - Explanation of the classification
            - company_name: str or None - Extracted company name
            - job_title: str or None - Extracted position title
            - status: str or None - Application status (applied/interview/offer/rejected)
            - email_id: str or None - Any reference number found
            
    Example:
        >>> result = extract_email_info_using_gemini("Thank you for applying to Google...")
        >>> result['is_job_application']
        True
        >>> result['company_name']
        'Google'
    """
    # Build the prompt for the LLM
    prompt = _build_classification_prompt(email_text)
    
    try:
        # Call the Gemini API
        response = client.models.generate_content(
            model=GEMINI_MODEL,
            contents=prompt,
        )
        
        # Get the text from the response
        result_text = response.text
        
        # Parse the JSON response
        data = _parse_llm_response(result_text)
        
        if data is None:
            # Failed to parse response
            print("Warning: Could not parse LLM response as JSON")
            return _create_empty_result(skipped=True, reason="Failed to parse LLM response")
        
        # Check if LLM classified this as a job application
        is_job_app = data.get("is_job_application", False)
        reasoning = data.get("reasoning", "No reasoning provided")
        
        if not is_job_app:
            # Not a job application - return empty result with reason
            print(f"  Skipped: {reasoning}")
            return _create_empty_result(skipped=True, reason=reasoning)
        
        # It's a job application - extract and return the details
        print(f"  Job email detected: {reasoning}")
        
        return {
            "company_name": data.get("company_name"),
            "job_title": data.get("job_title"),
            "status": data.get("status"),
            "email_id": data.get("email_id"),
            "is_job_application": True,
            "reasoning": reasoning
        }
            
    except Exception as e:
        # Handle any errors (API errors, network issues, etc.)
        error_message = str(e)
        print(f"  Error: {error_message}")
        
        result = _create_empty_result(skipped=True, reason=f"Error: {error_message}")
        result["error"] = error_message
        return result


# =============================================================================
# BATCH CLASSIFICATION
# =============================================================================

BATCH_SIZE = 10
MAX_BODY_LENGTH_FOR_BATCH = 1000


def _build_batch_classification_prompt(email_summaries: list[dict]) -> str:
    """
    Build a prompt that classifies multiple emails in a single LLM call.

    Each email_summary dict should have:
        - index: int (position in the batch, starting at 1)
        - subject: str
        - sender: str
        - body_snippet: str (truncated body text)

    By batching 10 emails into one call we reduce total API requests by ~10x,
    which is critical for staying within Gemini free-tier rate limits during
    bulk imports of hundreds or thousands of emails.
    """
    header = """Analyze each of the following emails. For EACH email, determine if it is a job or internship application email.

Consider these as job/internship emails:
- Application confirmations ("We received your application", "Thank you for applying")
- Interview invitations or scheduling
- Job/internship offers
- Rejection letters ("Unfortunately", "We decided to move forward with other candidates")
- Status updates about applications
- Recruiter outreach for specific positions

NOT job/internship emails:
- Marketing emails or promotions
- Surveys (like usability studies, feedback requests)
- Newsletter subscriptions
- Account notifications (password reset, login alerts)
- General promotional content
- Event invitations unrelated to job applications

Return ONLY a JSON array. Each element must be a JSON object with these fields:
{
    "index": <the email number>,
    "is_job_application": true or false,
    "reasoning": "brief 1-sentence explanation",
    "company_name": "company name" or null,
    "job_title": "position title" or null,
    "status": "applied" or "interview" or "offer" or "rejected" or "pending" or null
}

Here are the emails:

"""

    email_sections = []
    for item in email_summaries:
        section = (
            f"===== EMAIL #{item['index']} =====\n"
            f"Subject: {item['subject']}\n"
            f"From: {item['sender']}\n"
            f"Body: {item['body_snippet']}\n"
        )
        email_sections.append(section)

    return header + "\n".join(email_sections)


def _parse_batch_llm_response(response_text: str) -> list[dict] | None:
    """
    Parse the JSON array response from a batch classification call.

    The LLM should return a JSON array, but may wrap it in markdown fences
    or add extra text. This function tries multiple extraction approaches.
    """
    # Try 1: Direct parse
    try:
        result = json.loads(response_text)
        if isinstance(result, list):
            return result
    except json.JSONDecodeError:
        pass

    # Try 2: Find JSON array in the text
    match = re.search(r'\[[\s\S]+\]', response_text)
    if match:
        try:
            result = json.loads(match.group(0))
            if isinstance(result, list):
                return result
        except json.JSONDecodeError:
            pass

    return None


def extract_batch_email_info_using_gemini(email_summaries: list[dict]) -> list[dict]:
    """
    Classify multiple emails in a single Gemini API call.

    This is the batched version of extract_email_info_using_gemini.
    Instead of one API call per email, it sends up to BATCH_SIZE emails
    in a single prompt and gets back classification for all of them.

    Args:
        email_summaries: List of dicts, each with keys:
            - index: int (1-based position)
            - subject: str
            - sender: str
            - body_snippet: str (truncated to MAX_BODY_LENGTH_FOR_BATCH)

    Returns:
        List of classification dicts, one per email. Each dict has:
            - index: int
            - is_job_application: bool
            - reasoning: str
            - company_name: str or None
            - job_title: str or None
            - status: str or None

        On failure, returns a list of empty results so processing can continue.
    """
    if not email_summaries:
        return []

    prompt = _build_batch_classification_prompt(email_summaries)

    try:
        response = client.models.generate_content(
            model=GEMINI_MODEL,
            contents=prompt,
        )

        results = _parse_batch_llm_response(response.text)

        if results is None:
            print(f"Warning: Could not parse batch LLM response for {len(email_summaries)} emails")
            return [
                _create_empty_result(skipped=True, reason="Failed to parse batch LLM response")
                for _ in email_summaries
            ]

        # Make sure we got a result for every email in the batch.
        # If Gemini skipped some, fill in empty results.
        results_by_index = {r.get("index"): r for r in results}
        final_results = []
        for item in email_summaries:
            idx = item["index"]
            if idx in results_by_index:
                r = results_by_index[idx]
                if r.get("is_job_application", False):
                    final_results.append({
                        "index": idx,
                        "is_job_application": True,
                        "company_name": r.get("company_name"),
                        "job_title": r.get("job_title"),
                        "status": r.get("status"),
                        "reasoning": r.get("reasoning", ""),
                    })
                else:
                    final_results.append({
                        "index": idx,
                        "is_job_application": False,
                        "reasoning": r.get("reasoning", "Not a job email"),
                        "company_name": None,
                        "job_title": None,
                        "status": None,
                    })
            else:
                final_results.append(
                    _create_empty_result(skipped=True, reason="Missing from batch response")
                )

        return final_results

    except Exception as e:
        error_message = str(e)
        print(f"Batch LLM error: {error_message}")
        return [
            _create_empty_result(skipped=True, reason=f"Batch error: {error_message}")
            for _ in email_summaries
        ]


def prepare_email_summary(email_index: int, extracted_email) -> dict:
    """
    Create a compact summary of an email for batch classification.

    Truncates the body to MAX_BODY_LENGTH_FOR_BATCH characters to keep
    the batch prompt size manageable when processing 10 emails at once.

    Args:
        email_index: 1-based position in the batch
        extracted_email: An ExtractedEmail dataclass instance

    Returns:
        Dict ready to pass into extract_batch_email_info_using_gemini
    """
    body = extracted_email.body_text or extracted_email.snippet or ""
    if len(body) > MAX_BODY_LENGTH_FOR_BATCH:
        body = body[:MAX_BODY_LENGTH_FOR_BATCH] + "..."

    return {
        "index": email_index,
        "subject": extracted_email.headers.get("Subject", "(no subject)"),
        "sender": extracted_email.headers.get("From", "(unknown sender)"),
        "body_snippet": body,
    }


# =============================================================================
# STANDALONE EXECUTION
# =============================================================================

if __name__ == "__main__":
    """
    When run directly, this script reads an email from email_for_llm.txt
    and processes it through the LLM for testing purposes.
    """
    print("=" * 50)
    print("  LLM Email Classifier Test")
    print("=" * 50)
    print()
    
    # Read the email content from file
    try:
        with open('email_for_llm.txt', 'r', encoding='utf-8') as file:
            email_contents = file.read()
    except FileNotFoundError:
        print("Error: email_for_llm.txt not found")
        print("Run fetch_emails.py first to generate a test email file")
        exit(1)
    
    print("Processing email through Gemini...")
    print()
    
    # Extract info and print the result
    result = extract_email_info_using_gemini(email_contents)
    
    print()
    print("Result:")
    print(json.dumps(result, indent=2))
