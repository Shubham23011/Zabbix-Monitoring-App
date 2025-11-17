from pydantic import BaseModel, EmailStr

# Register
class UserCreate(BaseModel):
    username: str
    password: str
    email: EmailStr

# Login
class UserLogin(BaseModel):
    username: str
    password: str

# Reporting OTP
class ReportingRequest(BaseModel):
    username: str
    password: str

class VerifyOTPRequest(BaseModel):
    username: str
    otp: str

