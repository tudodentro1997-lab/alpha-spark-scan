
import axios from 'axios';

async function testRenderLogin() {
  const url = 'https://alpha-spark-scan.onrender.com/api/auth/login';
  console.log('Testando login no Render:', url);
  try {
    const response = await axios.post(url, {
      email: 'tudodentro1997@gmail.com',
      password: 'password' // Chutando uma senha para ver o erro
    });
    console.log('Resposta do Render:', response.data);
  } catch (error) {
    if (error.response) {
      console.log('Erro do Servidor (Render):', error.response.status, error.response.data);
    } else {
      console.error('Erro de Conexão:', error.message);
    }
  }
}

testRenderLogin();
