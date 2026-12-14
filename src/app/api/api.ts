import url from "../../utils/url";
import apiUrl from "../../utils/apiUrl";

// POST
export const postRequest = async (api_url: string, requestData: unknown) => {

    try {
        const response = await fetch(
            apiUrl(api_url),
            {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },

                body: JSON.stringify(requestData),
            }
        );

        const result = await response.json();

        console.log(result)

        return result

    } catch (error) {
        console.log(error)

        return "error"
    }

}

// GET
export const getRequest = async (api_url: string) => {

    try {
        const response = await fetch(
            apiUrl(api_url),
            {
                method: 'GET'
            }
        )

        const result = await response.json()

        return result
        
    } catch (error) {
        console.log(error)

        return "error"
    }

}

// 値を抽出
export const getValue = (status:string, message: unknown) => {

    return {
        "status": status,
        "message": message
    }

}

export const handleTranslate = async(text: string, targetLanguage: string) => {
    try {
      const res = await fetch(url('/api/translate'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ text, targetLanguage }),
      });

      const data = await res.json();
      console.log(data)
      if (data.translation) {
        return(data.translation);
      } else {
        console.error('Translation failed:', data.error);
      }
    } catch (error) {
      console.error('Error:', error);
    }
  };