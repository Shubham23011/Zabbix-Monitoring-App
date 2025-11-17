# from dotenv import load_dotenv
# import os, smtplib

# load_dotenv()
# HOST = os.getenv("SMTP_HOST","smtp.gmail.com")
# PORT = int(os.getenv("SMTP_PORT","587"))
# USER = os.getenv("SMTP_USER")
# PASS = os.getenv("SMTP_PASS")

# print("HOST:", HOST)
# print("USER present?", bool(USER))
# print("PASS present?", bool(PASS))

# try:
#     with smtplib.SMTP(HOST, PORT, timeout=15) as s:
#         s.set_debuglevel(1)
#         s.ehlo()
#         s.starttls()
#         s.ehlo()
#         s.login(USER, PASS)
#         print("LOGIN OK")
# except Exception as e:
#     print("AUTH ERROR:", repr(e))

from dotenv import load_dotenv
import os
# load .env from this script's folder explicitly (safer)
from pathlib import Path
here = Path(__file__).resolve().parent
load_dotenv(dotenv_path=here / ".env", override=True)
print(os.getenv("ZABBIX_URL"))
print(os.getenv("ZABBIX_USER"))
print(os.getenv("ZABBIX_PASS"))
